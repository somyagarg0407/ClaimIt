(function () {
  try {
    var stored = localStorage.getItem("claimit-theme");
    if (
      stored === "dark" ||
      (!stored && window.matchMedia("(prefers-color-scheme: dark)").matches)
    ) {
      document.documentElement.classList.add("dark");
    }
  } catch (e) {
    // Ignore storage access errors in restricted browser contexts.
  }
})();
