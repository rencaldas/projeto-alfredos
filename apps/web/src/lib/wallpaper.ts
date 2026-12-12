// Gráfico do GitHub no papel de parede da tela de bloqueio (só no app Android).
// O Android desenha e aplica (LockWallpaper.java); aqui só reduzimos a foto de fundo antes de mandar.

export type WallpaperPosition = 'top' | 'middle' | 'bottom';
export type WallpaperWeeks = 53 | 26 | 17;
export interface WallpaperStatus { enabled: boolean; position: WallpaperPosition; weeks: WallpaperWeeks; hasPhoto: boolean; result?: string }

/** Menos semanas, quadradinhos maiores: 4 meses vira um retângulo bem grosso. */
export const SIZES: { value: WallpaperWeeks; label: string }[] = [
  { value: 17, label: '4 meses (maior)' },
  { value: 26, label: '6 meses' },
  { value: 53, label: 'Ano todo' }
];

export const POSITIONS: { value: WallpaperPosition; label: string }[] = [
  { value: 'top', label: 'Em cima' },
  { value: 'middle', label: 'No meio' },
  { value: 'bottom', label: 'Embaixo' }
];

/** Maior lado da foto enviada: cobre telas de celular sem mandar megabytes pela ponte. */
export const PHOTO_MAX_SIDE = 2400;

/** Tamanho que cabe em {@code max} no maior lado, sem aumentar foto pequena. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Texto para cada resultado que o Android devolve ao aplicar. */
export function wallpaperMessage(result: string | undefined): string {
  switch (result) {
    case 'ok': return 'Gráfico na tela de bloqueio';
    case 'off': return 'Papel de parede do gráfico desligado';
    case 'no_data': return 'Ligado. O gráfico entra assim que o GitHub responder';
    case 'not_allowed': return 'Este aparelho não deixa apps trocarem o papel de parede';
    default: return 'Não foi possível trocar o papel de parede';
  }
}

/** Reduz a foto escolhida e devolve o JPEG em base64 (sem o prefixo data:). */
export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const url = canvas.toDataURL('image/jpeg', 0.88);
    return url.slice(url.indexOf(',') + 1);
  } finally {
    bitmap.close();
  }
}
