import { panelImageLimits } from './panel.js';

const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
const formatHint = 'Choose a PNG, JPEG, WebP or SVG image.';
const sizes = {
  photo: { width: 760, height: 760, type: 'image/jpeg', limit: panelImageLimits.photo },
  logo: { width: 480, height: 180, type: 'image/png', limit: panelImageLimits.logo },
  branding: { width: 640, height: 192, type: 'image/png', limit: 750_000 },
};

export async function prepareLocalImage(file, kind, signal) {
  signal.throwIfAborted();
  const options = sizes[kind];
  const extension = file.name.split('.').pop().toLowerCase();
  const type = Object.values(types).includes(file.type) ? file.type : types[extension];
  if (!type) throw new Error(formatHint);
  const url = URL.createObjectURL(file.type === type ? file : file.slice(0, file.size, type));
  const image = new Image();
  let cancel;
  try {
    await new Promise((resolve, reject) => {
      cancel = () => reject(new DOMException('Image selection cancelled.', 'AbortError'));
      image.onload = resolve;
      image.onerror = () => reject(new Error('This image could not be read. ' + formatHint));
      signal.addEventListener('abort', cancel, { once: true });
      image.src = url;
    });
    signal.throwIfAborted();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Choose an image with a visible width and height.');
    let scale = Math.min(1, options.width / image.naturalWidth, options.height / image.naturalHeight);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image.');
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      if (kind === 'photo') {
        context.fillStyle = '#F8F7F3';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL(options.type, 0.86);
      if (encoded.startsWith('data:' + options.type + ';base64,') && encoded.length <= options.limit) return encoded;
      scale *= 0.75;
    }
    throw new Error('Choose a smaller image and try again.');
  } finally {
    signal.removeEventListener('abort', cancel);
    image.onload = image.onerror = null;
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
