(() => {
  const link = document.getElementById("campaignGameLink");
  if (!link) return;

  // Match the site's existing definition of an active KICK account.
  function signedIn() {
    const account = window.SVETLONOSI_ACCOUNT;
    return !!(account?.getSession?.()?.user && account?.getProfile?.()?.kick_user_id);
  }

  function sync() {
    link.hidden = !signedIn();
  }

  window.addEventListener("svetlonosi-account-changed", sync);
  window.addEventListener("pageshow", sync);
  link.addEventListener("click", event => {
    if (signedIn()) return;
    event.preventDefault();
    sync();
    window.SVETLONOSI_ACCOUNT?.openRequired?.(link.href, "Hra 717");
  });

  // Account initialization can finish before this script loads.
  sync();
})();
