/** Photos are saved as plain addresses on older items and as { image, caption } on newer ones. */
export const asPhoto = (p) => (typeof p === 'string' ? { image: p, caption: '' } : { ...p, caption: p?.caption || '' });

export const asPhotos = (list) => (Array.isArray(list) ? list.filter(Boolean).map(asPhoto).filter((p) => p.image) : []);
