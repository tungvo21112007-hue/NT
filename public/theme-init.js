try {
  var theme = localStorage.getItem('novelvoice-theme');
  if (theme === 'book-dark') {
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'book-dark');
  }
} catch (_) {}
