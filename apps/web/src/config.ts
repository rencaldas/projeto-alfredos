// Projeto Supabase "alfredos". A chave publicável foi feita para ficar no navegador:
// quem protege os dados é o login e o RLS do banco, não o sigilo desta chave.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://dfsurjplpnkcdkzhqnvq.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_Cpc62-cvrlTt0n0PKdyvnA_OqEQanBE';
