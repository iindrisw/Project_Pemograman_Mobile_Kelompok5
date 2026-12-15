/*
 * Chikara Bake — shared recommendation model (production JavaScript)
 * Hybrid BPR + content profile. No price feature is read by this module.
 * Feature normalization is L2 per block, before applying each block weight.
 */

export const MODEL_VERSION = 'chikara-hybrid-tags-v1.0.0';
export const DEFAULT_OPTIONS = Object.freeze({
  dim: 16,
  epochs: 60,
  batchSize: 256,
  learningRate: 0.02,
  regularization: 0.05,
  seed: 0,
});

export const BLOCKS = Object.freeze([
  { key: 'tfidf', weight: 1.0 },
  { key: 'category', weight: 1.0 },
  { key: 'taste', weight: 0.5 },
  { key: 'texture', weight: 0.5 },
  { key: 'ingredient', weight: 0.5 },
  { key: 'drink_base', weight: 0.5 },
  { key: 'temperature', weight: 0.5 },
  { key: 'aroma', weight: 0.35 },
  { key: 'character', weight: 0.35 },
  { key: 'occasion', weight: 0.35 },
]);

const STOP_WORDS = new Set(
  'dan yang di ke dari the and with for a an of in on to is are dengan untuk atau'.split(' '),
);
const TAG_GROUPS = new Set(BLOCKS.filter((b) => !['tfidf', 'category'].includes(b.key)).map((b) => b.key));

function safeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function l2Normalize(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i] * values[i];
  const norm = Math.max(Math.sqrt(sum), 1e-12);
  for (let i = 0; i < values.length; i += 1) values[i] /= norm;
  return values;
}

function tokenize(product) {
  const text = `${product.nama ?? ''} ${product.deskripsi ?? ''}`.toLowerCase();
  return (text.match(/[a-z0-9]+/g) || []).filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function normalizeTag(tag) {
  if (typeof tag === 'string') return { slug: tag, tag_type: '' };
  return {
    slug: String(tag?.slug ?? tag?.name ?? '').toLowerCase(),
    tag_type: String(tag?.tag_type ?? tag?.type ?? '').toLowerCase(),
    label_id: tag?.label_id ? String(tag.label_id) : undefined,
  };
}

function productTags(product) {
  const raw = Array.isArray(product.tags) ? product.tags
    : Array.isArray(product.tag_slugs) ? product.tag_slugs : [];
  return raw.map(normalizeTag).filter((tag) => tag.slug);
}

function sparseFromDense(dense) {
  const indices = [];
  const values = [];
  for (let i = 0; i < dense.length; i += 1) {
    if (dense[i] !== 0) {
      indices.push(i);
      values.push(dense[i]);
    }
  }
  return { indices: Int32Array.from(indices), values: Float64Array.from(values) };
}

/**
 * Build independently L2-normalized feature blocks. The returned block rows
 * are dense vectors and are intentionally exposed for parity tests.
 */
export function buildFeatureBlocks(products) {
  const docs = products.map(tokenize);
  const tokens = [...new Set(docs.flat())].sort();
  const categories = [...new Set(products.map((p) => String(p.kategori ?? '').toLowerCase()))].sort();
  const tagVocab = {};
  for (const key of TAG_GROUPS) {
    tagVocab[key] = [...new Set(products.flatMap(productTags)
      .filter((tag) => tag.tag_type === key)
      .map((tag) => tag.slug))].sort();
  }

  const result = {};
  const nProducts = products.length;
  const tf = docs.map(() => new Map());
  const df = new Map(tokens.map((token) => [token, 0]));
  docs.forEach((doc, row) => {
    for (const token of doc) tf[row].set(token, (tf[row].get(token) || 0) + 1);
    for (const token of new Set(doc)) df.set(token, df.get(token) + 1);
  });

  const tfidfRows = products.map((_, row) => {
    const vector = new Float64Array(tokens.length);
    for (let j = 0; j < tokens.length; j += 1) {
      const term = tokens[j];
      const count = tf[row].get(term) || 0;
      if (count) vector[j] = count * (Math.log((1 + nProducts) / (1 + df.get(term))) + 1);
    }
    return l2Normalize(vector);
  });
  result.tfidf = { weight: 1.0, names: tokens, rows: tfidfRows };

  const categoryIndex = new Map(categories.map((value, index) => [value, index]));
  result.category = {
    weight: 1.0,
    names: categories,
    rows: products.map((product) => {
      const vector = new Float64Array(categories.length);
      if (categories.length) vector[categoryIndex.get(String(product.kategori ?? '').toLowerCase())] = 1;
      return l2Normalize(vector);
    }),
  };

  for (const { key, weight } of BLOCKS) {
    if (key === 'tfidf' || key === 'category') continue;
    const names = tagVocab[key];
    const index = new Map(names.map((value, i) => [value, i]));
    result[key] = {
      weight,
      names,
      rows: products.map((product) => {
        const vector = new Float64Array(names.length);
        for (const tag of productTags(product)) {
          if (tag.tag_type === key && index.has(tag.slug)) vector[index.get(tag.slug)] = 1;
        }
        return l2Normalize(vector);
      }),
    };
  }

  // Flatten sparse feature rows for the BPR projection, keeping weights separate
  // from the normalized feature values so score_details can report each block.
  let offset = 0;
  const offsets = {};
  for (const { key } of BLOCKS) {
    offsets[key] = offset;
    offset += result[key].names.length;
  }
  const sparseRows = products.map((_, itemIndex) => {
    const indices = [];
    const values = [];
    for (const { key, weight } of BLOCKS) {
      const row = result[key].rows[itemIndex];
      for (let j = 0; j < row.length; j += 1) {
        if (row[j] !== 0) {
          indices.push(offsets[key] + j);
          values.push(row[j] * weight);
        }
      }
    }
    return { indices: Int32Array.from(indices), values: Float64Array.from(values) };
  });
  return { blocks: result, sparseRows, offsets, dimension: offset };
}

/** Aggregate basket and purchase events into one weighted row per user/product. */
export function buildInteractionRows(data, productIdSet = null) {
  const aggregate = new Map();
  const get = (userId, productId) => {
    const key = `${userId}\u0001${productId}`;
    if (!aggregate.has(key)) aggregate.set(key, { user_id: userId, product_id: productId, quantity: 0, cart_adds: 0, latest: null });
    return aggregate.get(key);
  };
  const allowed = productIdSet ? new Set([...productIdSet].map(String)) : null;
  for (const row of data.penjualan || []) {
    if (!row?.user_id || row.product_id == null) continue;
    const productId = String(row.product_id);
    if (allowed && !allowed.has(productId)) continue;
    const item = get(String(row.user_id), productId);
    item.quantity += Math.max(1, safeNumber(row.jumlah, 1));
    if (row.created_at && (!item.latest || String(row.created_at) > item.latest)) item.latest = String(row.created_at);
  }
  for (const row of data.keranjang || []) {
    if (row?.aksi !== 'tambah' || !row.user_id || row.product_id == null) continue;
    const productId = String(row.product_id);
    if (allowed && !allowed.has(productId)) continue;
    const item = get(String(row.user_id), productId);
    item.cart_adds += 1;
    if (row.created_at && (!item.latest || String(row.created_at) > item.latest)) item.latest = String(row.created_at);
  }
  return [...aggregate.values()].map((item) => ({
    user_id: item.user_id,
    product_id: item.product_id,
    quantity: item.quantity,
    cart_adds: item.cart_adds,
    weight: (item.quantity > 0 ? 3 * (1 + Math.log(item.quantity)) : 0)
      + (item.cart_adds > 0 ? 1 * (1 + Math.log(item.cart_adds)) : 0),
    bought: item.quantity > 0,
    latest: item.latest,
  })).filter((row) => row.weight > 0)
    .sort((a, b) => a.user_id.localeCompare(b.user_id) || a.product_id.localeCompare(b.product_id));
}

function dot(a, b) {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) sum += a[i] * b[i];
  return sum;
}

function buildContentProfiles(interactions, userIds, productIndex, featureSet) {
  const profiles = new Map();
  for (const userId of userIds) {
    const byBlock = {};
    for (const { key } of BLOCKS) byBlock[key] = new Float64Array(featureSet.blocks[key].names.length);
    profiles.set(userId, byBlock);
  }
  // Single pass over interactions avoids O(users × interactions) rescanning.
  for (const interaction of interactions) {
    const byBlock = profiles.get(interaction.user_id);
    const rowIndex = productIndex.get(interaction.product_id);
    if (!byBlock || rowIndex == null) continue;
    for (const { key } of BLOCKS) {
      const source = featureSet.blocks[key].rows[rowIndex];
      const target = byBlock[key];
      for (let j = 0; j < target.length; j += 1) target[j] += source[j] * interaction.weight;
    }
  }
  for (const byBlock of profiles.values()) {
    for (const { key } of BLOCKS) l2Normalize(byBlock[key]);
  }
  return profiles;
}

/** Content-only scores, also used as the fallback for users with 1–2 products. */
export function scoreContentOnly(featureSet, profile, itemIndex) {
  const contributions = { collaborative: 0, tfidf: 0, category: 0, tags: {}, item_bias: 0 };
  let content = 0;
  for (const { key, weight } of BLOCKS) {
    const block = featureSet.blocks[key];
    const value = weight * dot(profile[key], block.rows[itemIndex]);
    if (key === 'tfidf' || key === 'category') contributions[key] = value;
    else contributions.tags[key] = value;
    content += value;
  }
  contributions.content = content;
  return { raw_score: content, contributions };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function initializeNormal(length, random) {
  const result = new Float64Array(length);
  for (let i = 0; i < length; i += 1) {
    let a = 0;
    while (a === 0) a = random();
    const b = random();
    result[i] = 0.1 * Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
  }
  return result;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function trainBpr({ userIds, productIds, interactions, featureSet, options }) {
  const { dim, epochs, batchSize, learningRate, regularization, seed } = options;
  const userIndex = new Map(userIds.map((id, index) => [id, index]));
  const itemIndex = new Map(productIds.map((id, index) => [id, index]));
  const nUsers = userIds.length;
  const nItems = productIds.length;
  const random = mulberry32(seed);
  const P = initializeNormal(nUsers * dim, random);
  const E = initializeNormal(nItems * dim, random);
  const W = initializeNormal(featureSet.dimension * dim, random);
  const bias = new Float64Array(nItems);

  const positivesByUser = new Map(userIds.map((id) => [id, new Set()]));
  const warmSet = new Set();
  for (const row of interactions) {
    positivesByUser.get(row.user_id)?.add(itemIndex.get(row.product_id));
    warmSet.add(itemIndex.get(row.product_id));
  }
  const warm = [...warmSet].sort((a, b) => a - b);
  const negativesByUser = new Map();
  for (const userId of userIds) {
    const positive = positivesByUser.get(userId) || new Set();
    // Unobserved catalog items may be sampled as implicit negatives, including cold items.
    negativesByUser.set(userId, Array.from({ length: nItems }, (_, item) => item).filter((item) => !positive.has(item)));
  }

  const samples = interactions.filter((row) => (negativesByUser.get(row.user_id) || []).length > 0);
  if (!samples.length || !featureSet.dimension || !nItems) return null;
  const cumulative = [];
  let totalWeight = 0;
  for (const row of samples) {
    totalWeight += row.weight;
    cumulative.push(totalWeight);
  }
  const choosePositive = () => {
    const value = random() * totalWeight;
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return samples[lo];
  };

  const params = { P, E, W, bias };
  const first = { P: new Float64Array(P.length), E: new Float64Array(E.length), W: new Float64Array(W.length), bias: new Float64Array(bias.length) };
  const second = { P: new Float64Array(P.length), E: new Float64Array(E.length), W: new Float64Array(W.length), bias: new Float64Array(bias.length) };
  let step = 0;
  const updateAdam = (grads) => {
    step += 1;
    const c1 = 1 - Math.pow(0.9, step);
    const c2 = 1 - Math.pow(0.999, step);
    for (const key of Object.keys(params)) {
      const values = params[key];
      const grad = grads[key];
      for (let i = 0; i < values.length; i += 1) {
        first[key][i] = 0.9 * first[key][i] + 0.1 * grad[i];
        second[key][i] = 0.999 * second[key][i] + 0.001 * grad[i] * grad[i];
        values[i] -= learningRate * (first[key][i] / c1) / (Math.sqrt(second[key][i] / c2) + 1e-8);
      }
    }
  };

  const nSamples = Math.max(samples.length, 2048);
  const featureRows = featureSet.sparseRows;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const batchUsers = new Int32Array(nSamples);
    const batchPositive = new Int32Array(nSamples);
    const batchNegative = new Int32Array(nSamples);
    for (let s = 0; s < nSamples; s += 1) {
      const positive = choosePositive();
      const u = userIndex.get(positive.user_id);
      const i = itemIndex.get(positive.product_id);
      const negatives = negativesByUser.get(positive.user_id);
      batchUsers[s] = u;
      batchPositive[s] = i;
      batchNegative[s] = negatives[Math.floor(random() * negatives.length)];
    }

    for (let start = 0; start < nSamples; start += batchSize) {
      const size = Math.min(batchSize, nSamples - start);
      const Q = new Float64Array(nItems * dim);
      for (let item = 0; item < nItems; item += 1) {
        const base = item * dim;
        for (let d = 0; d < dim; d += 1) Q[base + d] = E[base + d];
        const sparse = featureRows[item];
        for (let t = 0; t < sparse.indices.length; t += 1) {
          const fbase = sparse.indices[t] * dim;
          const value = sparse.values[t];
          for (let d = 0; d < dim; d += 1) Q[base + d] += value * W[fbase + d];
        }
      }
      const gP = new Float64Array(P.length);
      const gE = new Float64Array(E.length);
      const gW = new Float64Array(W.length);
      const gBias = new Float64Array(bias.length);
      const gQ = new Float64Array(Q.length);

      for (let s = 0; s < size; s += 1) {
        const uBase = batchUsers[start + s] * dim;
        const positive = batchPositive[start + s];
        const negative = batchNegative[start + s];
        const iBase = positive * dim;
        const jBase = negative * dim;
        let margin = bias[positive] - bias[negative];
        for (let d = 0; d < dim; d += 1) margin += (Q[iBase + d] - Q[jBase + d]) * P[uBase + d];
        const gradient = 1 / (1 + Math.exp(Math.max(-30, Math.min(30, margin))));
        const scale = gradient / size;
        for (let d = 0; d < dim; d += 1) {
          const pu = P[uBase + d];
          const difference = Q[iBase + d] - Q[jBase + d];
          gP[uBase + d] += -scale * difference + regularization * pu / size;
          gQ[iBase + d] -= scale * pu;
          gQ[jBase + d] += scale * pu;
          gE[iBase + d] += -scale * pu + regularization * E[iBase + d] / size;
          gE[jBase + d] += scale * pu + regularization * E[jBase + d] / size;
        }
        gBias[positive] -= scale;
        gBias[negative] += scale;
      }

      for (let item = 0; item < nItems; item += 1) {
        const sparse = featureRows[item];
        const qbase = item * dim;
        for (let t = 0; t < sparse.indices.length; t += 1) {
          const fbase = sparse.indices[t] * dim;
          const value = sparse.values[t];
          for (let d = 0; d < dim; d += 1) gW[fbase + d] += value * gQ[qbase + d];
        }
      }
      for (let i = 0; i < gW.length; i += 1) gW[i] += regularization * W[i] / size;
      updateAdam({ P: gP, E: gE, W: gW, bias: gBias });
    }
  }

  const warmBias = warm.map((item) => bias[item]);
  const fallbackBias = median(warmBias);
  for (let item = 0; item < nItems; item += 1) {
    if (!warmSet.has(item)) {
      for (let d = 0; d < dim; d += 1) E[item * dim + d] = 0;
      bias[item] = fallbackBias;
    }
  }
  return { P, E, W, bias, userIndex, itemIndex, dim, warmSet };
}

function hybridContributions(model, featureSet, userIndex, itemIndex) {
  const dim = model.dim;
  const uBase = userIndex * dim;
  const iBase = itemIndex * dim;
  let collaborative = 0;
  for (let d = 0; d < dim; d += 1) collaborative += model.P[uBase + d] * model.E[iBase + d];
  const contributions = { collaborative, tfidf: 0, category: 0, tags: {}, item_bias: model.bias[itemIndex] };
  for (const { key, weight } of BLOCKS) {
    const block = featureSet.blocks[key];
    const row = block.rows[itemIndex];
    let value = 0;
    for (let f = 0; f < row.length; f += 1) {
      if (row[f] === 0) continue;
      const featureIndex = featureSet.offsets[key] + f;
      const wBase = featureIndex * dim;
      for (let d = 0; d < dim; d += 1) value += model.P[uBase + d] * row[f] * model.W[wBase + d];
    }
    value *= weight;
    if (key === 'tfidf' || key === 'category') contributions[key] = value;
    else contributions.tags[key] = value;
  }
  const tagTotal = Object.values(contributions.tags).reduce((sum, value) => sum + value, 0);
  const content = contributions.tfidf + contributions.category + tagTotal;
  const rawScore = collaborative + content + contributions.item_bias;
  contributions.content = content;
  return { raw_score: rawScore, contributions };
}

function buildWhy(product, profile, featureSet) {
  const reasons = [];
  for (const tag of productTags(product)) {
    if (!TAG_GROUPS.has(tag.tag_type)) continue;
    const names = featureSet.blocks[tag.tag_type].names;
    const index = names.indexOf(tag.slug);
    if (index < 0) continue;
    const preference = profile[tag.tag_type][index];
    if (preference > 0) {
      reasons.push({
        group: tag.tag_type,
        slug: tag.slug,
        label: tag.label_id || tag.slug.replaceAll('-', ' '),
        preference,
      });
    }
  }
  return reasons.sort((a, b) => b.preference - a.preference).slice(0, 3);
}

/** Calculate full raw-score rankings for every user with at least one interaction. */
export function hitungRekomendasi(data, options = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const products = (data.produk || []).filter((p) => p?.id != null).map((p) => ({ ...p, id: String(p.id) }));
  if (!products.length) return { rows: [], user_ids: [], ringkasan: { nUser: 0, nProduk: 0, nInteraksi: 0, nHybrid: 0, nContentBased: 0, nBaris: 0 } };
  const productIds = products.map((p) => p.id);
  if (new Set(productIds).size !== productIds.length) throw new Error('ID produk duplikat dalam katalog.');
  const productIndex = new Map(productIds.map((id, index) => [id, index]));
  const interactions = buildInteractionRows(data, productIndex.keys());
  const userIds = [...new Set(interactions.map((row) => row.user_id))].sort();
  if (!userIds.length) return { rows: [], user_ids: [], ringkasan: { nUser: 0, nProduk: products.length, nInteraksi: 0, nHybrid: 0, nContentBased: 0, nBaris: 0 } };

  const productCounts = new Map(userIds.map((id) => [id, new Set()]));
  for (const row of interactions) productCounts.get(row.user_id).add(row.product_id);
  const hybridUsers = userIds.filter((id) => productCounts.get(id).size >= 3);
  const hybridUserSet = new Set(hybridUsers);
  const hybridInteractions = interactions.filter((row) => hybridUserSet.has(row.user_id));
  const featureSet = buildFeatureBlocks(products);
  const profiles = buildContentProfiles(interactions, userIds, productIndex, featureSet);
  const bpr = hybridUsers.length ? trainBpr({
    userIds: hybridUsers,
    productIds,
    interactions: hybridInteractions,
    featureSet,
    options: opts,
  }) : null;
  const bprUsers = bpr ? new Set(hybridUsers.filter((id) => bpr.userIndex.has(id))) : new Set();

  const rows = [];
  let nHybrid = 0;
  let nContentBased = 0;
  for (const userId of userIds) {
    const useHybrid = bprUsers.has(userId);
    if (useHybrid) nHybrid += 1;
    else nContentBased += 1;
    const profile = profiles.get(userId);
    const candidates = products.map((product, itemIndex) => {
      const breakdown = useHybrid
        ? hybridContributions(bpr, featureSet, bpr.userIndex.get(userId), itemIndex)
        : scoreContentOnly(featureSet, profile, itemIndex);
      return {
        product_id: product.id,
        skor: breakdown.raw_score,
        strategi: useHybrid ? 'hybrid' : 'content_based',
        score_details: {
          model_version: MODEL_VERSION,
          strategy: useHybrid ? 'hybrid_bpr' : 'content_based',
          raw_score: breakdown.raw_score,
          contributions: breakdown.contributions,
          why: buildWhy(product, profile, featureSet),
        },
      };
    });
    candidates.sort((a, b) => b.skor - a.skor || a.product_id.localeCompare(b.product_id));
    candidates.forEach((candidate, index) => rows.push({ user_id: userId, ...candidate, rank: index + 1 }));
  }

  return {
    rows,
    user_ids: userIds,
    ringkasan: {
      nUser: userIds.length,
      nProduk: products.length,
      nInteraksi: interactions.length,
      nHybrid,
      nContentBased,
      nBaris: rows.length,
    },
  };
}

export const __test = Object.freeze({
  l2Normalize, tokenize, productTags, dot, buildContentProfiles,
  scoreContentOnly, hybridContributions,
});
