// Shared by the live gallery and the design previews.
export function externalLink(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

let viewer;
function getViewer() {
  if (viewer) return viewer;
  viewer = document.createElement('dialog');
  viewer.className = 'image-viewer';
  viewer.setAttribute('aria-labelledby', 'image-viewer-title');
  viewer.innerHTML = '<div class="image-viewer-head"><h2 id="image-viewer-title"></h2><button type="button" class="image-viewer-close" aria-label="이미지 닫기">✕</button></div><img class="image-viewer-image"><p class="image-viewer-error" role="status" hidden>이미지를 불러오지 못했습니다.</p>';
  document.body.append(viewer);
  viewer.querySelector('button').onclick = () => viewer.close();
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const rect = viewer.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
  });
  let previousOverflow;
  viewer.addEventListener('close', () => {
    document.body.style.overflow = previousOverflow;
    viewer.querySelector('img').removeAttribute('src');
  });
  viewer.openImage = (source, title) => {
    const image = viewer.querySelector('img');
    viewer.querySelector('h2').textContent = title;
    viewer.querySelector('.image-viewer-error').hidden = true;
    image.hidden = false;
    image.alt = title;
    image.onerror = () => { image.hidden = true; viewer.querySelector('.image-viewer-error').hidden = false; };
    image.src = source;
    if (!viewer.open) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      viewer.showModal();
    }
  };
  return viewer;
}

export function bindPicture(picture, { image, title, link }) {
  const url = externalLink(link);
  const control = document.createElement(url ? 'a' : 'button');
  control.className = 'picture-action';
  const img = picture.querySelector('img');
  if (url) {
    control.href = url;
    control.target = '_blank';
    control.rel = 'noopener noreferrer';
    control.setAttribute('aria-label', `${title} · 링크 새 창으로 열기`);
    control.title = '링크 새 창으로 열기 ↗';
  } else {
    control.type = 'button';
    control.setAttribute('aria-label', `${title} · 이미지 크게 보기`);
    control.setAttribute('aria-haspopup', 'dialog');
    control.title = '이미지 크게 보기';
    control.onclick = () => getViewer().openImage(image, title);
  }
  control.append(img);
  picture.prepend(control);
}
