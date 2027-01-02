// Match the GLC site. Local and self-hosted copies never load the Google tag.
if (location.origin === 'https://jeffrau.ca') {
  const measurement_id = 'G-ZH40EKV8PE';
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', measurement_id);
  window.addEventListener('load', () => {
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurement_id;
    document.head.append(tag);
  }, {once: true});
}
