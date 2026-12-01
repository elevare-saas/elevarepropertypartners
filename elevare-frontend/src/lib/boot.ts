/* The loading screen in index.html (#boot): fades out once the page is ready.
   waitForPhotos: also wait for the photos on the first screen (the rest show their own spinner as they load).
   Never waits longer than MAX_WAIT, so a slow or failed photo can't keep visitors on the loading screen. */
const MAX_WAIT = 6000;

export function finishBoot({waitForPhotos = false} = {}) {
  const boot = document.getElementById('boot');
  if (!boot || boot.dataset.closing) return;
  boot.dataset.closing = '1';
  const hide = () => {
    boot.classList.add('boot-done');
    setTimeout(() => boot.remove(), 500);
  };
  /* let React paint first */
  setTimeout(() => {
    if (!waitForPhotos) return hide();
    const onScreen = [...document.images].filter(img => {
      const r = img.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < innerHeight && !img.closest('#boot');
    });
    const pending = onScreen
      .filter(img => !img.complete)
      .map(
        img =>
          new Promise<void>(done => {
            img.addEventListener('load', () => done(), {once: true});
            img.addEventListener('error', () => done(), {once: true});
          })
      );
    Promise.race([Promise.all(pending), new Promise(done => setTimeout(done, MAX_WAIT))]).then(hide);
  }, 60);
}
