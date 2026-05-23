document.addEventListener('DOMContentLoaded', () => {
  document.body.classList.add('page-loaded');
  initFileDropZone();
});

function initFileDropZone() {
  const zone = document.getElementById('file-drop-zone');
  if (!zone) return;

  ['dragenter', 'dragover'].forEach((ev) => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
    });
  });
  zone.addEventListener('drop', (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length && typeof addFiles === 'function') {
      addFiles(files);
    }
  });
}
