#!/usr/bin/env python3
"""Chikara Bake hybrid recommender + academic evaluation.

Production counterpart: supabase/functions/_shared/recommender_model.js.
The preprocessing and score decomposition are parity-tested against that module.
BPR training uses NumPy for efficient experiments; exact optimizer trajectories are
not promised to be bit-for-bit identical to the JavaScript runtime.

CSV source files:
  products.csv: id,nama,kategori,deskripsi[,tags]
  penjualan.csv: user_id,product_id,jumlah,created_at
  keranjang_log.csv (optional): user_id,product_id,aksi,created_at
  tags.csv + product_tags.csv (optional, preferred for tags)

Synthetic data is only a pipeline smoke test, never research evidence.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
from collections import defaultdict
from typing import Any

import numpy as np
import pandas as pd

MODEL_VERSION = "chikara-hybrid-tags-v1.0.0"
DIM_DEFAULT = 16
EPOCHS_DEFAULT = 60
BATCH_DEFAULT = 256
LR_DEFAULT = 0.02
REG_DEFAULT = 0.05
W_BELI = 3.0
W_KERANJANG = 1.0
STOP_WORDS = set("dan yang di ke dari the and with for a an of in on to is are dengan untuk atau".split())
BLOCK_CONFIG = [
    ("tfidf", 1.0), ("category", 1.0),
    ("taste", 0.5), ("texture", 0.5), ("ingredient", 0.5),
    ("drink_base", 0.5), ("temperature", 0.5),
    ("aroma", 0.35), ("character", 0.35), ("occasion", 0.35),
]
TAG_GROUPS = {key for key, _ in BLOCK_CONFIG if key not in {"tfidf", "category"}}


def _text(value: Any) -> str:
    return "" if value is None or (isinstance(value, float) and np.isnan(value)) else str(value)


def _parse_tags(raw: Any) -> list[dict[str, str]]:
    if raw is None or (isinstance(raw, float) and np.isnan(raw)) or raw == "":
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            # A simple comma-separated slug list is accepted only as a convenience;
            # tag types still need to be supplied by the official tag joins.
            raw = [x.strip() for x in raw.split(",") if x.strip()]
    if not isinstance(raw, list):
        return []
    out = []
    for tag in raw:
        if isinstance(tag, str):
            out.append({"slug": tag.lower(), "tag_type": ""})
        elif isinstance(tag, dict):
            slug = _text(tag.get("slug") or tag.get("name")).lower()
            tag_type = _text(tag.get("tag_type") or tag.get("type")).lower()
            if slug:
                out.append({"slug": slug, "tag_type": tag_type,
                            "label_id": _text(tag.get("label_id"))})
    return out


def attach_tags(products: pd.DataFrame, data_dir: str | None = None) -> pd.DataFrame:
    """Attach official tag objects from tags.csv + product_tags.csv when present."""
    products = products.copy()
    products["tags"] = products.get("tags", pd.Series([[] for _ in range(len(products))])).apply(_parse_tags)
    if not data_dir:
        return products
    f_tags = os.path.join(data_dir, "tags.csv")
    f_product_tags = os.path.join(data_dir, "product_tags.csv")
    if os.path.exists(f_tags) and os.path.exists(f_product_tags):
        tags = pd.read_csv(f_tags, dtype=str).fillna("")
        links = pd.read_csv(f_product_tags, dtype=str).fillna("")
        required_tags = {"id", "slug", "tag_type"}
        required_links = {"product_id", "tag_id"}
        if required_tags.issubset(tags.columns) and required_links.issubset(links.columns):
            joined = links.merge(tags, left_on="tag_id", right_on="id", how="inner")
            by_product: dict[str, list[dict[str, str]]] = defaultdict(list)
            for row in joined.to_dict("records"):
                by_product[str(row["product_id"])].append({
                    "slug": str(row["slug"]).lower(),
                    "tag_type": str(row["tag_type"]).lower(),
                    "label_id": str(row.get("label_id", "")),
                })
            products["tags"] = products["id"].astype(str).map(by_product).apply(
                lambda value: value if isinstance(value, list) else [])
    return products


def baca_csv(data_dir: str) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    products_path = os.path.join(data_dir, "products.csv")
    sales_path = os.path.join(data_dir, "penjualan.csv")
    cart_path = os.path.join(data_dir, "keranjang_log.csv")
    if not os.path.exists(products_path) or not os.path.exists(sales_path):
        raise FileNotFoundError("CSV wajib: products.csv dan penjualan.csv")
    products = pd.read_csv(products_path, dtype=str).fillna("")
    sales = pd.read_csv(sales_path, dtype=str).fillna("")
    if os.path.exists(cart_path):
        cart = pd.read_csv(cart_path, dtype=str).fillna("")
    else:
        cart = pd.DataFrame(columns=["user_id", "product_id", "aksi", "created_at"])
    products = attach_tags(products, data_dir)
    for column in ("id", "nama", "kategori", "deskripsi"):
        if column not in products:
            products[column] = ""
    for column in ("user_id", "product_id", "jumlah", "created_at"):
        if column not in sales:
            sales[column] = ""
    for column in ("user_id", "product_id", "aksi", "created_at"):
        if column not in cart:
            cart[column] = ""
    return products, sales, cart


def build_interaction_rows(products: pd.DataFrame | list[dict], sales: pd.DataFrame | list[dict],
                           cart: pd.DataFrame | list[dict]) -> list[dict[str, Any]]:
    p_records = products.to_dict("records") if isinstance(products, pd.DataFrame) else products
    s_records = sales.to_dict("records") if isinstance(sales, pd.DataFrame) else sales
    c_records = cart.to_dict("records") if isinstance(cart, pd.DataFrame) else cart
    allowed = {str(row.get("id")) for row in p_records}
    aggregate: dict[tuple[str, str], dict[str, Any]] = {}

    def get(user_id: str, product_id: str) -> dict[str, Any]:
        key = (user_id, product_id)
        if key not in aggregate:
            aggregate[key] = {"user_id": user_id, "product_id": product_id,
                              "quantity": 0.0, "cart_adds": 0, "latest": None}
        return aggregate[key]

    for row in s_records:
        if not row.get("user_id") or row.get("product_id") is None:
            continue
        pid = str(row["product_id"])
        if pid not in allowed:
            continue
        item = get(str(row["user_id"]), pid)
        try:
            quantity = float(row.get("jumlah") or 1)
        except (TypeError, ValueError):
            quantity = 1.0
        item["quantity"] += max(1.0, quantity if np.isfinite(quantity) else 1.0)
        stamp = _text(row.get("created_at")) or None
        if stamp and (item["latest"] is None or stamp > item["latest"]):
            item["latest"] = stamp
    for row in c_records:
        if row.get("aksi") != "tambah" or not row.get("user_id") or row.get("product_id") is None:
            continue
        pid = str(row["product_id"])
        if pid not in allowed:
            continue
        item = get(str(row["user_id"]), pid)
        item["cart_adds"] += 1
        stamp = _text(row.get("created_at")) or None
        if stamp and (item["latest"] is None or stamp > item["latest"]):
            item["latest"] = stamp

    out = []
    for item in aggregate.values():
        quantity = item["quantity"]
        adds = item["cart_adds"]
        weight = (W_BELI * (1 + math.log(quantity)) if quantity > 0 else 0.0) + \
                 (W_KERANJANG * (1 + math.log(adds)) if adds > 0 else 0.0)
        if weight > 0:
            out.append({**item, "weight": float(weight), "bought": quantity > 0})
    out.sort(key=lambda row: (row["user_id"], row["product_id"]))
    return out


def _l2_rows(matrix: np.ndarray) -> np.ndarray:
    if matrix.size == 0:
        return matrix.astype(np.float64)
    norms = np.maximum(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-12)
    return matrix / norms


def _product_tags(product: dict) -> list[dict[str, str]]:
    return _parse_tags(product.get("tags", []))


def build_feature_blocks(products: pd.DataFrame | list[dict]) -> dict[str, Any]:
    records = products.to_dict("records") if isinstance(products, pd.DataFrame) else products
    docs = []
    for row in records:
        tokens = re.findall(r"[a-z0-9]+", f"{_text(row.get('nama'))} {_text(row.get('deskripsi'))}".lower())
        docs.append([word for word in tokens if len(word) > 2 and word not in STOP_WORDS])
    words = sorted({word for doc in docs for word in doc})
    categories = sorted({str(row.get("kategori") or "").lower() for row in records})
    vocabulary: dict[str, list[str]] = {"tfidf": words, "category": categories}
    for group in TAG_GROUPS:
        vocabulary[group] = sorted({tag["slug"] for row in records for tag in _product_tags(row)
                                    if tag.get("tag_type") == group})

    n_products = len(records)
    tf = np.zeros((n_products, len(words)), dtype=np.float64)
    index = {word: i for i, word in enumerate(words)}
    for i, doc in enumerate(docs):
        for word in doc:
            tf[i, index[word]] += 1.0
    if words:
        df = (tf > 0).sum(axis=0)
        idf = np.log((1 + n_products) / (1 + df)) + 1.0
        tfidf = _l2_rows(tf * idf)
    else:
        tfidf = tf

    category_index = {value: i for i, value in enumerate(categories)}
    category_matrix = np.zeros((n_products, len(categories)), dtype=np.float64)
    for i, row in enumerate(records):
        if categories:
            category_matrix[i, category_index[str(row.get("kategori") or "").lower()]] = 1.0
    category_matrix = _l2_rows(category_matrix)

    blocks: dict[str, dict[str, Any]] = {
        "tfidf": {"weight": 1.0, "names": words, "rows": tfidf},
        "category": {"weight": 1.0, "names": categories, "rows": category_matrix},
    }
    for group, weight in BLOCK_CONFIG:
        if group in {"tfidf", "category"}:
            continue
        names = vocabulary[group]
        name_index = {value: i for i, value in enumerate(names)}
        matrix = np.zeros((n_products, len(names)), dtype=np.float64)
        for i, row in enumerate(records):
            for tag in _product_tags(row):
                if tag.get("tag_type") == group and tag["slug"] in name_index:
                    matrix[i, name_index[tag["slug"]]] = 1.0
        blocks[group] = {"weight": weight, "names": names, "rows": _l2_rows(matrix)}

    offsets: dict[str, int] = {}
    offset = 0
    weighted_parts = []
    for group, weight in BLOCK_CONFIG:
        offsets[group] = offset
        matrix = blocks[group]["rows"]
        weighted_parts.append(matrix * weight)
        offset += matrix.shape[1]
    weighted_features = np.hstack(weighted_parts) if weighted_parts else np.zeros((n_products, 0))
    return {"blocks": blocks, "offsets": offsets, "dimension": offset,
            "weighted_features": weighted_features, "vocabulary": vocabulary}


def build_content_profiles(interactions: list[dict], user_ids: list[str], feature_set: dict,
                           product_index: dict[str, int]) -> dict[str, dict[str, np.ndarray]]:
    profiles = {}
    for user_id in user_ids:
        profiles[user_id] = {
            group: np.zeros(feature_set["blocks"][group]["rows"].shape[1], dtype=np.float64)
            for group, _ in BLOCK_CONFIG
        }
    # Single pass avoids rescanning every interaction once per user.
    for row in interactions:
        profile = profiles.get(row["user_id"])
        if profile is None:
            continue
        item_index = product_index[row["product_id"]]
        for group, _ in BLOCK_CONFIG:
            profile[group] += feature_set["blocks"][group]["rows"][item_index] * row["weight"]
    for profile in profiles.values():
        for group, _ in BLOCK_CONFIG:
            vector = profile[group]
            norm = max(float(np.linalg.norm(vector)), 1e-12)
            profile[group] = vector / norm
    return profiles


def score_content_only(feature_set: dict, profile: dict[str, np.ndarray], item_index: int) -> dict[str, Any]:
    contributions: dict[str, Any] = {"collaborative": 0.0, "tfidf": 0.0,
                                     "category": 0.0, "tags": {}, "item_bias": 0.0}
    content = 0.0
    for group, weight in BLOCK_CONFIG:
        value = float(weight * np.dot(profile[group], feature_set["blocks"][group]["rows"][item_index]))
        if group in {"tfidf", "category"}:
            contributions[group] = value
        else:
            contributions["tags"][group] = value
        content += value
    contributions["content"] = content
    return {"raw_score": content, "contributions": contributions}


def score_hybrid_components(feature_set: dict, user_vector: np.ndarray,
                            item_embedding: np.ndarray, projection: np.ndarray,
                            item_bias: float, item_index: int) -> dict[str, Any]:
    """Raw BPR score decomposition matching hybridContributions() in JavaScript."""
    collaborative = float(np.dot(user_vector, item_embedding))
    contributions: dict[str, Any] = {"collaborative": collaborative, "tfidf": 0.0,
                                     "category": 0.0, "tags": {}, "item_bias": float(item_bias)}
    for group, weight in BLOCK_CONFIG:
        block = feature_set["blocks"][group]
        start = feature_set["offsets"][group]
        end = start + len(block["names"])
        value = float(weight * np.dot(user_vector, block["rows"][item_index] @ projection[start:end]))
        if group in {"tfidf", "category"}:
            contributions[group] = value
        else:
            contributions["tags"][group] = value
    contributions["content"] = float(contributions["tfidf"] + contributions["category"]
                                       + sum(contributions["tags"].values()))
    raw_score = float(collaborative + contributions["content"] + contributions["item_bias"])
    return {"raw_score": raw_score, "contributions": contributions}


class Adam:
    def __init__(self, params: dict[str, np.ndarray], lr: float):
        self.lr, self.t = lr, 0
        self.m = {key: np.zeros_like(value) for key, value in params.items()}
        self.v = {key: np.zeros_like(value) for key, value in params.items()}

    def step(self, params: dict[str, np.ndarray], grads: dict[str, np.ndarray]) -> None:
        self.t += 1
        for key, grad in grads.items():
            self.m[key] = 0.9 * self.m[key] + 0.1 * grad
            self.v[key] = 0.999 * self.v[key] + 0.001 * grad * grad
            m_hat = self.m[key] / (1 - 0.9 ** self.t)
            v_hat = self.v[key] / (1 - 0.999 ** self.t)
            params[key] -= self.lr * m_hat / (np.sqrt(v_hat) + 1e-8)


class BPR:
    """BPR item vector: E[i] + weighted_features[i] @ W."""
    def __init__(self, n_users: int, n_items: int, F: np.ndarray | None,
                 dim: int = DIM_DEFAULT, reg: float = REG_DEFAULT,
                 lr: float = LR_DEFAULT, seed: int = 0):
        rng = np.random.default_rng(seed)
        self.F, self.reg, self.lr, self.rng = F, reg, lr, rng
        self.trained = False
        self.params = {
            "P": rng.normal(0, 0.1, (n_users, dim)),
            "E": rng.normal(0, 0.1, (n_items, dim)),
            "bias": np.zeros(n_items, dtype=np.float64),
        }
        if F is not None:
            self.params["W"] = rng.normal(0, 0.1, (F.shape[1], dim))

    def item_vectors(self) -> np.ndarray:
        Q = self.params["E"].copy()
        if self.F is not None and self.F.shape[1]:
            Q += self.F @ self.params["W"]
        return Q

    def score_matrix(self, users: np.ndarray) -> np.ndarray:
        return self.params["P"][users] @ self.item_vectors().T + self.params["bias"]

    def fit(self, u: np.ndarray, i: np.ndarray, w: np.ndarray,
            epochs: int = EPOCHS_DEFAULT, batch: int = BATCH_DEFAULT,
            warm_items: np.ndarray | None = None, seen_by_user: dict[int, set[int]] | None = None):
        P, E, bias = self.params["P"], self.params["E"], self.params["bias"]
        n_users, n_items = P.shape[0], E.shape[0]
        if not len(u):
            return self
        seen = seen_by_user or {uid: set(i[u == uid].tolist()) for uid in np.unique(u)}
        warm = np.unique(i) if warm_items is None else np.asarray(warm_items, dtype=int)
        negatives = {uid: np.array([item for item in range(n_items) if item not in seen.get(int(uid), set())], dtype=int)
                     for uid in np.unique(u)}
        usable = np.array([k for k, uid in enumerate(u) if len(negatives.get(int(uid), [])) > 0], dtype=int)
        if not len(usable):
            return self
        self.trained = True
        prob = w[usable] / w[usable].sum()
        opt = Adam(self.params, self.lr)
        n_samples = max(len(usable), 2048)
        for _ in range(epochs):
            chosen = self.rng.choice(usable, size=n_samples, p=prob)
            uu, ii = u[chosen], i[chosen]
            jj = np.array([self.rng.choice(negatives[int(uid)]) for uid in uu], dtype=int)
            for start in range(0, n_samples, batch):
                ub, ib, jb = uu[start:start + batch], ii[start:start + batch], jj[start:start + batch]
                bs = len(ub)
                Q = self.item_vectors()
                pu = P[ub]
                qi, qj = Q[ib], Q[jb]
                margin = ((qi - qj) * pu).sum(axis=1) + bias[ib] - bias[jb]
                g = 1.0 / (1.0 + np.exp(np.clip(margin, -30, 30)))
                c = (g / bs)[:, None]
                gP = np.zeros_like(P)
                gE = np.zeros_like(E)
                gb = np.zeros_like(bias)
                np.add.at(gP, ub, -c * (qi - qj) + self.reg * pu / bs)
                np.add.at(gE, ib, -c * pu + self.reg * E[ib] / bs)
                np.add.at(gE, jb, c * pu + self.reg * E[jb] / bs)
                np.add.at(gb, ib, -c[:, 0])
                np.add.at(gb, jb, c[:, 0])
                grads = {"P": gP, "E": gE, "bias": gb}
                if self.F is not None and self.F.shape[1]:
                    W = self.params["W"]
                    grads["W"] = np.zeros_like(W)
                    gQ = np.zeros_like(Q)
                    np.add.at(gQ, ib, -c * pu)
                    np.add.at(gQ, jb, c * pu)
                    grads["W"] = self.F.T @ gQ + self.reg * W / bs
                opt.step(self.params, grads)
        warm_bias = bias[warm]
        fallback_bias = float(np.median(warm_bias)) if len(warm_bias) else 0.0
        if len(warm):
            cold = np.setdiff1d(np.arange(n_items), warm)
            if len(cold):
                E[cold] = 0.0
                bias[cold] = fallback_bias
        self.warm_items = warm
        return self


def _fit_for_users(interactions: list[dict], user_ids: list[str], n_products: int,
                   feature_set: dict | None, dim: int, epochs: int, lr: float,
                   reg: float, seed: int) -> tuple[BPR | None, list[str]]:
    product_ids = sorted({row["product_id"] for row in interactions})
    # caller's catalog order is preserved via IDs mapped outside this helper; here only indexes matter
    user_item_sets: dict[str, set[str]] = defaultdict(set)
    for row in interactions:
        user_item_sets[row["user_id"]].add(row["product_id"])
    eligible = [uid for uid in user_ids if len(user_item_sets[uid]) >= 3]
    if not eligible:
        return None, []
    item_ids = getattr(feature_set, "_item_ids", None)
    if item_ids is None:
        # feature_set is a dict; the catalog index order is attached by fit_recommender.
        item_ids = feature_set.get("_item_ids") if feature_set else None
    if item_ids is None:
        raise ValueError("Internal: item ID order missing")
    u_map = {uid: i for i, uid in enumerate(eligible)}
    i_map = {pid: i for i, pid in enumerate(item_ids)}
    fit_rows = [row for row in interactions if row["user_id"] in u_map]
    u = np.array([u_map[row["user_id"]] for row in fit_rows], dtype=int)
    i = np.array([i_map[row["product_id"]] for row in fit_rows], dtype=int)
    w = np.array([row["weight"] for row in fit_rows], dtype=np.float64)
    seen = {u_map[uid]: {i_map[pid] for pid in user_item_sets[uid]} for uid in eligible}
    F = feature_set["weighted_features"] if feature_set is not None else None
    model = BPR(len(eligible), n_products, F, dim, reg, lr, seed)
    warm = np.unique(i)
    model.fit(u, i, w, epochs, BATCH_DEFAULT, warm, seen)
    if not model.trained:
        return None, []
    model.user_index = u_map
    model.item_index = i_map
    return model, eligible


def fit_recommender(products: pd.DataFrame, interactions: list[dict],
                    dim: int = DIM_DEFAULT, epochs: int = EPOCHS_DEFAULT,
                    lr: float = LR_DEFAULT, reg: float = REG_DEFAULT,
                    seed: int = 0) -> dict[str, Any]:
    records = products.to_dict("records")
    item_ids = [str(row["id"]) for row in records]
    item_index = {pid: i for i, pid in enumerate(item_ids)}
    user_ids = sorted({row["user_id"] for row in interactions})
    feature_set = build_feature_blocks(records)
    feature_set["_item_ids"] = item_ids
    product_counts = {uid: len({row["product_id"] for row in interactions if row["user_id"] == uid})
                      for uid in user_ids}
    profiles = build_content_profiles(interactions, user_ids, feature_set, item_index)
    model, eligible = _fit_for_users(interactions, user_ids, len(records), feature_set,
                                     dim, epochs, lr, reg, seed)
    return {"products": records, "item_ids": item_ids, "item_index": item_index,
            "user_ids": user_ids, "product_counts": product_counts,
            "profiles": profiles, "features": feature_set,
            "bpr": model, "hybrid_users": set(eligible)}


def build_why(product: dict, profile: dict[str, np.ndarray], feature_set: dict) -> list[dict[str, Any]]:
    reasons = []
    for tag in _product_tags(product):
        group = tag.get("tag_type")
        if group not in TAG_GROUPS:
            continue
        names = feature_set["blocks"][group]["names"]
        try:
            index = names.index(tag["slug"])
        except ValueError:
            continue
        preference = float(profile[group][index])
        if preference > 0:
            reasons.append({"group": group, "slug": tag["slug"],
                            "label": tag.get("label_id") or tag["slug"].replace("-", " "),
                            "preference": preference})
    return sorted(reasons, key=lambda row: -row["preference"])[:3]


def score_user(model: dict[str, Any], user_id: str) -> list[dict[str, Any]]:
    features = model["features"]
    products = model["products"]
    profile = model["profiles"][user_id]
    bpr = model["bpr"]
    use_hybrid = bpr is not None and user_id in model["hybrid_users"]
    output = []
    for item_index, product in enumerate(products):
        if not use_hybrid:
            details = score_content_only(features, profile, item_index)
            score = details["raw_score"]
            contributions = details["contributions"]
        else:
            uidx = bpr.user_index[user_id]
            P = bpr.params["P"][uidx]
            E = bpr.params["E"][item_index]
            W = bpr.params["W"]
            details = score_hybrid_components(features, P, E, W, float(bpr.params["bias"][item_index]), item_index)
            score = details["raw_score"]
            contributions = details["contributions"]
        output.append({"user_id": user_id, "product_id": str(product["id"]),
                       "skor": float(score), "strategi": "hybrid" if use_hybrid else "content_based",
                       "score_details": {"model_version": MODEL_VERSION,
                                         "strategy": "hybrid_bpr" if use_hybrid else "content_based",
                                         "raw_score": float(score), "contributions": contributions,
                                         "why": build_why(product, profile, features)}})
    output.sort(key=lambda row: (-row["skor"], row["product_id"]))
    for rank, row in enumerate(output, start=1):
        row["rank"] = rank
    return output


def _relevant_set(test: pd.DataFrame, target: str) -> dict[str, set[str]]:
    rows = test if target == "semua" else test[test["bought"]]
    return rows.groupby("user_id")["product_id"].apply(lambda values: set(map(str, values))).to_dict()


def evaluate_model_suite(products: pd.DataFrame, train_interactions: list[dict], test_interactions: list[dict],
                         target: str = "semua", k: int = 5, epochs: int = EPOCHS_DEFAULT,
                         dim: int = DIM_DEFAULT, seed: int = 0) -> dict[str, Any] | None:
    """Compare popularity, content-only, CF-only BPR and final hybrid model."""
    if not train_interactions or not test_interactions:
        return None
    hybrid = fit_recommender(products, train_interactions, dim=dim, epochs=epochs, seed=seed)
    product_ids = hybrid["item_ids"]
    product_index = hybrid["item_index"]
    user_ids = hybrid["user_ids"]
    item_count = len(product_ids)
    test_df = pd.DataFrame(test_interactions)
    relevant = _relevant_set(test_df, target)
    eval_users = [uid for uid in relevant if uid in hybrid["profiles"]]
    if not eval_users:
        return None

    popularity = np.zeros(item_count, dtype=np.float64)
    for row in train_interactions:
        popularity[product_index[row["product_id"]]] += row["weight"]
    popularity_order = sorted(range(item_count), key=lambda idx: (-popularity[idx], product_ids[idx]))

    # CF-only baseline keeps the existing academic comparison without content features.
    cf_user_index = {uid: index for index, uid in enumerate(user_ids)}
    u = np.array([cf_user_index[row["user_id"]] for row in train_interactions], dtype=int)
    i = np.array([product_index[row["product_id"]] for row in train_interactions], dtype=int)
    w = np.array([row["weight"] for row in train_interactions], dtype=np.float64)
    seen = {cf_user_index[uid]: {product_index[row["product_id"]] for row in train_interactions
                                 if row["user_id"] == uid} for uid in user_ids}
    cf_model = BPR(len(user_ids), item_count, None, dim=dim, seed=seed)
    cf_model.fit(u, i, w, epochs=epochs, warm_items=np.unique(i), seen_by_user=seen)

    methods: dict[str, list[list[str]]] = {
        "Popularity": [],
        "Content-only": [],
        "CF-only (BPR)": [],
        "Hybrid (BPR + TF-IDF + kategori + tag)": [],
    }
    users_used: dict[str, list[str]] = {name: [] for name in methods}
    catalog_seen: dict[str, set[str]] = {name: set() for name in methods}

    for uid in eval_users:
        content_profile = hybrid["profiles"][uid]
        content_order = sorted(
            range(item_count),
            key=lambda idx: (-score_content_only(hybrid["features"], content_profile, idx)["raw_score"], product_ids[idx]),
        )
        hybrid_order = [product_index[row["product_id"]] for row in score_user(hybrid, uid)]
        cf_order = list(np.argsort(-cf_model.score_matrix(np.array([cf_user_index[uid]]))[0], kind="stable"))
        rankings = {
            "Popularity": [product_ids[idx] for idx in popularity_order[:k]],
            "Content-only": [product_ids[idx] for idx in content_order[:k]],
            "Hybrid (BPR + TF-IDF + kategori + tag)": [product_ids[idx] for idx in hybrid_order[:k]],
        }
        if cf_model.trained:
            rankings["CF-only (BPR)"] = [product_ids[idx] for idx in cf_order[:k]]
        for method, ranked in rankings.items():
            methods[method].append(ranked)
            users_used[method].append(uid)
            catalog_seen[method].update(ranked)

    output = {}
    for method, ranked_users in methods.items():
        precision, recall = [], []
        relevant_pairs = 0
        for uid, ranked in zip(users_used[method], ranked_users):
            target_items = relevant[uid]
            hits = len(set(ranked) & target_items)
            precision.append(hits / k)
            recall.append(hits / max(1, len(target_items)))
            relevant_pairs += len(target_items)
        status = "ok" if len(ranked_users) >= 5 and relevant_pairs >= 5 else "insufficient_data"
        output[method] = {
            "status": status,
            "precision_at_5": float(np.mean(precision)) if precision else 0.0,
            "recall_at_5": float(np.mean(recall)) if recall else 0.0,
            "recommendation_coverage": float(len(catalog_seen[method]) / max(1, item_count)),
            "users_evaluated": len(ranked_users),
            "relevant_user_product_pairs": int(relevant_pairs),
        }
    return output


def split_time(interactions: list[dict], fraction: float = 0.2, min_rows: int = 3):
    frame = pd.DataFrame(interactions)
    train_rows, test_rows = [], []
    for _, group in frame.groupby("user_id"):
        group = group.sort_values("latest", kind="stable", na_position="first")
        if len(group) < min_rows:
            train_rows.extend(group.to_dict("records"))
            continue
        n_test = max(1, int(round(len(group) * fraction)))
        train_rows.extend(group.iloc[:-n_test].to_dict("records"))
        test_rows.extend(group.iloc[-n_test:].to_dict("records"))
    return train_rows, test_rows


def split_cold_items(interactions: list[dict], n_items: int, fraction: float, seed: int):
    if n_items < 2:
        return interactions, []
    rng = np.random.default_rng(seed)
    cold_count = min(n_items - 1, max(1, int(n_items * fraction)))
    item_ids = np.array(sorted({row["product_id"] for row in interactions}))
    if len(item_ids) < 2:
        return interactions, []
    cold = set(rng.choice(item_ids, size=min(cold_count, len(item_ids) - 1), replace=False).tolist())
    return ([row for row in interactions if row["product_id"] not in cold],
            [row for row in interactions if row["product_id"] in cold])


def add_synthetic_tags(products: pd.DataFrame) -> pd.DataFrame:
    """Deterministic tag labels for synthetic pipeline data only."""
    taste_terms = {"sweet": ["sweet", "chocolate", "cream", "fruit", "glaze"],
                   "savory": ["garlic", "sausage", "cheese", "olive", "meat"],
                   "sour": ["lemon", "fruit"]}
    texture_terms = {"soft": ["soft", "moist", "cream"], "fluffy": ["fluffy", "sponge"],
                     "crispy": ["crisp", "toasted"], "flaky": ["flaky", "pastry"],
                     "chewy": ["chewy"], "creamy": ["cream", "creamy"]}
    ingredient_terms = {slug: [slug.replace("-", " ")] for slug in
                        ["chocolate", "cheese", "butter", "matcha", "coffee", "milk", "fruit", "nuts", "meat", "vegetables"]}
    aroma_terms = {"buttery": ["butter"], "chocolatey": ["chocolate"], "cheesy": ["cheese"],
                   "nutty": ["almond", "nuts"], "fruity": ["fruit", "apple", "strawberry", "lemon"],
                   "herbal": ["rosemary", "herb"], "vanilla": ["vanilla"]}
    character_terms = {"rich": ["rich", "ganache"], "light": ["light"], "refreshing": ["fresh", "lemon"],
                       "milky": ["milk"], "strong": ["strong", "espresso"], "earthy": ["matcha"]}
    result = []
    for row in products.to_dict("records"):
        text = f"{row.get('nama', '')} {row.get('deskripsi', '')}".lower()
        tags = []
        for group, mapping in [("taste", taste_terms), ("texture", texture_terms),
                               ("ingredient", ingredient_terms), ("aroma", aroma_terms),
                               ("character", character_terms)]:
            for slug, hints in mapping.items():
                if any(hint in text for hint in hints):
                    tags.append({"slug": slug, "tag_type": group, "label_id": slug.replace("-", " ")})
        if str(row.get("kategori", "")) == "Drinks":
            if "coffee" in text or "espresso" in text:
                tags.append({"slug": "coffee-based", "tag_type": "drink_base", "label_id": "berbasis kopi"})
            if "tea" in text or "matcha" in text:
                tags.append({"slug": "tea-based", "tag_type": "drink_base", "label_id": "berbasis teh"})
            if "cold" in text or "iced" in text:
                tags.append({"slug": "cold", "tag_type": "temperature", "label_id": "dingin"})
            if "hot" in text or "steamed" in text:
                tags.append({"slug": "hot", "tag_type": "temperature", "label_id": "panas"})
        if any(word in text for word in ("breakfast", "morning")):
            tags.append({"slug": "breakfast", "tag_type": "occasion", "label_id": "sarapan"})
        if any(word in text for word in ("snack", "cookie", "roll")):
            tags.append({"slug": "snack", "tag_type": "occasion", "label_id": "camilan"})
        if any(word in text for word in ("cake", "tart", "dessert", "tiramisu")):
            tags.append({"slug": "dessert", "tag_type": "occasion", "label_id": "dessert"})
        row["tags"] = tags
        result.append(row)
    return pd.DataFrame(result)


def data_sintetis(out_dir: str, n_users: int = 100, seed: int = 0):
    catalog = [
        ("Classic Sourdough", "Bread", "slow fermented sourdough loaf with crisp crust"),
        ("Baguette", "Bread", "french baguette crisp crust soft crumb butter"),
        ("Whole Wheat Loaf", "Bread", "healthy whole wheat bread with seeds"),
        ("Milk Bread", "Bread", "soft fluffy milk bread slightly sweet butter"),
        ("Focaccia Rosemary", "Bread", "olive oil focaccia with rosemary and cheese"),
        ("Garlic Bread", "Bread", "toasted bread with garlic butter and cheese"),
        ("Brioche", "Bread", "rich buttery brioche bun"),
        ("Ciabatta", "Bread", "rustic ciabatta olive oil crisp crust"),
        ("Butter Croissant", "Pastries", "flaky croissant layered with french butter"),
        ("Pain au Chocolat", "Pastries", "flaky pastry with dark chocolate filling"),
        ("Cinnamon Roll", "Pastries", "sweet roll with cinnamon and cream cheese frosting"),
        ("Apple Danish", "Pastries", "danish pastry with apple fruit filling"),
        ("Almond Croissant", "Pastries", "croissant with almond cream butter"),
        ("Cheese Danish", "Pastries", "danish pastry with creamy cheese"),
        ("Chocolate Eclair", "Pastries", "choux pastry with cream and chocolate glaze"),
        ("Sausage Puff", "Pastries", "puff pastry with sausage and cheese"),
        ("Red Velvet Slice", "Cakes", "red velvet cake with cream cheese frosting"),
        ("Chocolate Cake", "Cakes", "moist dark chocolate cake with chocolate ganache"),
        ("New York Cheesecake", "Cakes", "creamy cheese cake with biscuit base"),
        ("Tiramisu", "Cakes", "coffee soaked layered cake with mascarpone cheese"),
        ("Lemon Tart", "Cakes", "tart with fresh lemon fruit curd"),
        ("Strawberry Shortcake", "Cakes", "sponge cake with fresh strawberry fruit and cream"),
        ("Carrot Cake", "Cakes", "spiced carrot cake with cream cheese"),
        ("Matcha Cake", "Cakes", "green tea matcha sponge cake with cream"),
        ("Cafe Latte", "Drinks", "espresso coffee with steamed milk"),
        ("Cappuccino", "Drinks", "espresso coffee with milk foam"),
        ("Iced Americano", "Drinks", "cold espresso coffee over ice"),
        ("Matcha Latte", "Drinks", "green tea matcha with milk"),
        ("Hot Chocolate", "Drinks", "rich hot chocolate drink"),
        ("Cold Brew", "Drinks", "slow steeped cold brew coffee"),
    ]
    products = pd.DataFrame([{"id": f"p{i:03d}", "nama": a, "kategori": b, "deskripsi": c}
                             for i, (a, b, c) in enumerate(catalog)])
    products = add_synthetic_tags(products)
    rng = np.random.default_rng(seed)
    cats = sorted(products["kategori"].unique())
    cat_idx = products["kategori"].map({key: i for i, key in enumerate(cats)}).to_numpy()
    n_events = []
    sales = []
    cart = []
    for user in range(n_users):
        uid = f"u{user:04d}"
        preference = rng.dirichlet(np.full(len(cats), 0.6))
        prob = preference[cat_idx] + 0.08
        prob = prob / prob.sum()
        event_count = int(rng.integers(6, 18))
        time_counter = 0
        for _ in range(event_count):
            time_counter += int(rng.integers(1, 5))
            item = int(rng.choice(len(products), p=prob))
            pid = products.iloc[item]["id"]
            stamp = pd.Timestamp("2026-09-01", tz="UTC") + pd.Timedelta(hours=6 * time_counter)
            cart.append({"user_id": uid, "product_id": pid, "aksi": "tambah", "created_at": stamp.isoformat()})
            if rng.random() < 0.55:
                sales.append({"user_id": uid, "product_id": pid,
                              "jumlah": int(rng.integers(1, 4)),
                              "created_at": (stamp + pd.Timedelta(minutes=5)).isoformat()})
    os.makedirs(out_dir, exist_ok=True)
    products.to_csv(os.path.join(out_dir, "products.csv"), index=False)
    pd.DataFrame(sales).to_csv(os.path.join(out_dir, "penjualan.csv"), index=False)
    pd.DataFrame(cart).to_csv(os.path.join(out_dir, "keranjang_log.csv"), index=False)
    return products, pd.DataFrame(sales), pd.DataFrame(cart)


def main() -> int:
    parser = argparse.ArgumentParser(description="Chikara Bake hybrid recommendation experiments")
    parser.add_argument("--source", choices=["synthetic", "csv"], default="synthetic")
    parser.add_argument("--data-dir", default="data/real")
    parser.add_argument("--out-dir", default=None)
    parser.add_argument("--seeds", type=int, default=5)
    parser.add_argument("--dim", type=int, default=DIM_DEFAULT)
    parser.add_argument("--epochs", type=int, default=EPOCHS_DEFAULT)
    parser.add_argument("--reg", type=float, default=REG_DEFAULT)
    parser.add_argument("--lr", type=float, default=LR_DEFAULT)
    parser.add_argument("--k", type=int, default=5)
    parser.add_argument("--cold-frac", type=float, default=0.2)
    parser.add_argument("--target", choices=["semua", "beli"], default="semua")
    args = parser.parse_args()
    out_dir = args.out_dir or os.path.join("artifacts", args.source)
    os.makedirs(out_dir, exist_ok=True)

    if args.source == "synthetic":
        print("PERINGATAN: data sintetis hanya untuk smoke test, bukan hasil penelitian.")
        products, sales, cart = data_sintetis(os.path.join("data", "synthetic"))
    else:
        products, sales, cart = baca_csv(args.data_dir)
    products = attach_tags(products, args.data_dir if args.source == "csv" else None)
    interactions = build_interaction_rows(products, sales, cart)
    user_ids = sorted({row["user_id"] for row in interactions})
    print(f"Users={len(user_ids)} | Products={len(products)} | User-product pairs={len(interactions)}")
    if len(user_ids) < 20 or len(interactions) < 100:
        print("CATATAN: data masih sedikit; metrik evaluasi dapat tidak stabil.")

    eval_results: dict[str, Any] = {"model_version": MODEL_VERSION, "standard": {}, "cold_item": {}}
    for scenario in ("standard", "cold_item"):
        per_method: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for seed in range(args.seeds):
            if scenario == "standard":
                train_rows, test_rows = split_time(interactions)
            else:
                train_rows, test_rows = split_cold_items(interactions, len(products), args.cold_frac, seed)
            metrics = evaluate_model_suite(products, train_rows, test_rows, args.target,
                                           args.k, args.epochs, args.dim, seed)
            if metrics:
                for method, value in metrics.items():
                    per_method[method].append(value)
        if not per_method:
            eval_results[scenario] = {"status": "insufficient_data",
                                      "reason": "Tidak tersedia data train/test yang dapat dievaluasi."}
            continue
        scenario_output = {}
        for method, rows in per_method.items():
            valid = [row for row in rows if row["status"] == "ok"]
            if not valid:
                scenario_output[method] = {"status": "insufficient_data", "runs": len(rows),
                                           "reason": "Belum cukup user/pasangan relevan untuk evaluasi yang layak."}
            else:
                scenario_output[method] = {
                    "status": "ok", "runs": len(valid),
                    "precision_at_5_mean": float(np.mean([row["precision_at_5"] for row in valid])),
                    "precision_at_5_std": float(np.std([row["precision_at_5"] for row in valid])),
                    "recall_at_5_mean": float(np.mean([row["recall_at_5"] for row in valid])),
                    "recall_at_5_std": float(np.std([row["recall_at_5"] for row in valid])),
                    "recommendation_coverage_mean": float(np.mean([row["recommendation_coverage"] for row in valid])),
                    "users_evaluated_mean": float(np.mean([row["users_evaluated"] for row in valid])),
                }
        eval_results[scenario] = scenario_output
    with open(os.path.join(out_dir, "metrics.json"), "w", encoding="utf-8") as handle:
        json.dump({"source": args.source, "model_version": MODEL_VERSION,
                   "parameters": {"dim": args.dim, "epochs": args.epochs, "learning_rate": args.lr,
                                  "regularization": args.reg, "batch_size": BATCH_DEFAULT,
                                  "weights": {key: weight for key, weight in BLOCK_CONFIG}},
                   "target": args.target, "k": args.k,
                   "n_users": len(user_ids), "n_products": len(products),
                   "n_interactions": len(interactions), "evaluation": eval_results},
                  handle, indent=2, ensure_ascii=False)

    final_model = fit_recommender(products, interactions, args.dim, args.epochs,
                                  args.lr, args.reg, seed=0)
    recommendation_rows = []
    for user_id in final_model["user_ids"]:
        recommendation_rows.extend(score_user(final_model, user_id))
    export_rows = []
    for row in recommendation_rows:
        export_rows.append({**row, "score_details": json.dumps(row["score_details"], ensure_ascii=False)})
    pd.DataFrame(export_rows).to_csv(os.path.join(out_dir, "rekomendasi.csv"), index=False)
    if final_model["bpr"] is not None:
        np.save(os.path.join(out_dir, "user_embeddings.npy"), final_model["bpr"].params["P"])
        np.save(os.path.join(out_dir, "item_embeddings.npy"), final_model["bpr"].item_vectors())
        np.save(os.path.join(out_dir, "item_bias.npy"), final_model["bpr"].params["bias"])
        with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as handle:
            json.dump({"model_version": MODEL_VERSION,
                       "users": list(final_model["bpr"].user_index.keys()),
                       "items": final_model["item_ids"]}, handle, indent=2)
        vocabulary = {key: value for key, value in final_model["features"]["vocabulary"].items()}
        with open(os.path.join(out_dir, "feature_vocabulary.json"), "w", encoding="utf-8") as handle:
            json.dump(vocabulary, handle, indent=2, ensure_ascii=False)
    print(f"Saved metrics.json and full rankings to {out_dir}")
    print("Catatan: evaluasi Insufficient Data tidak boleh dipresentasikan sebagai performa model.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
