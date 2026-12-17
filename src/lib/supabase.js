import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Ambil konfigurasi dari .env
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    '[supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY belum terbaca. ' +
      'Pastikan file .env ada di root project.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // Native Android/iOS menggunakan AsyncStorage.
    // Web menggunakan storage bawaan browser.
    ...(Platform.OS !== 'web' && {
      storage: AsyncStorage,
    }),

    // OAuth menggunakan PKCE.
    flowType: 'pkce',

    autoRefreshToken: true,
    persistSession: true,

    // URL callback diproses otomatis oleh Supabase pada Web.
    // Pada Android/iOS kita proses secara manual.
    detectSessionInUrl: Platform.OS === 'web',
  },
});
