export interface CompressedImage {
  dataUrl: string;
  width: number;
  height: number;
}

/** 读取图片并按最大尺寸压缩为 JPEG Data URL（白色背景，适配平面图/照片） */
export async function compressImage(
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.82,
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 15 * 1024 * 1024) throw new Error('图片不能超过 15MB');

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持图片处理');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  return { dataUrl: canvas.toDataURL('image/jpeg', quality), width, height };
}

export interface SceneExportMarker {
  x: number;
  y: number;
  label: string;
  status: string;
}

const STATUS_COLORS: Record<string, string> = {
  online: '#12918f',
  offline: '#8ea1ad',
  inactive: '#c98a2e',
  disabled: '#d0503f',
};

/** 把平面图与设备节点合成为 PNG 并触发下载 */
export async function exportScenePng(input: {
  background: string | null;
  width: number;
  height: number;
  title: string;
  markers: SceneExportMarker[];
}): Promise<void> {
  const width = Math.min(Math.max(input.width, 400), 2400);
  const height = Math.min(Math.max(input.height, 300), 2400);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持图片导出');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);

  if (input.background) {
    const image = new Image();
    image.src = input.background;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('平面图加载失败'));
    });
    context.drawImage(image, 0, 0, width, height);
  } else {
    // 无平面图时绘制网格底图
    context.strokeStyle = '#e3ecec';
    context.lineWidth = 1;
    const step = 48;
    for (let x = 0; x <= width; x += step) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
  }

  // 标题
  context.fillStyle = 'rgba(7, 21, 33, 0.72)';
  context.fillRect(16, 16, Math.min(360, width - 32), 36);
  context.fillStyle = '#ffffff';
  context.font = '600 16px system-ui, sans-serif';
  context.textBaseline = 'middle';
  context.fillText(input.title.slice(0, 24), 28, 35);

  for (const marker of input.markers) {
    const x = (marker.x / 100) * width;
    const y = (marker.y / 100) * height;
    const color = STATUS_COLORS[marker.status] ?? '#8ea1ad';

    context.beginPath();
    context.arc(x, y, 9, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(255,255,255,0.92)';
    context.stroke();

    const text = marker.label.slice(0, 16);
    context.font = '500 12px system-ui, sans-serif';
    const textWidth = context.measureText(text).width;
    const labelX = x - textWidth / 2 - 6;
    const labelY = y + 14;
    context.fillStyle = 'rgba(7, 21, 33, 0.72)';
    context.fillRect(labelX, labelY, textWidth + 12, 20);
    context.fillStyle = '#ffffff';
    context.textBaseline = 'middle';
    context.fillText(text, labelX + 6, labelY + 10);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('导出失败');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${input.title || 'scene'}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
