// Preserve links shared before this view had its own page.
function openSavedView() {
  if (location.hash === '#england-wales') location.replace('./england-wales/');
}
openSavedView();
window.addEventListener('hashchange', openSavedView);
