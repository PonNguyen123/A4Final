const Data = (() => {
  const cache = {};

  async function loadJSON(path) {
    if (cache[path]) return cache[path];
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Load failed: ${path}`);
    const json = await res.json();
    cache[path] = json;
    return json;
  }

  async function loadAll() {
    const [places, products, pricebook, services, vnSuggest] = await Promise.all([
      loadJSON("data/places.json"),
      loadJSON("data/products.json"),
      loadJSON("data/pricebook.json"),
      loadJSON("data/services.json"),
      loadJSON("data/vn_suggestions.json")
    ]);
    return { places, products, pricebook, services, vnSuggest };
  }

  return { loadJSON, loadAll };
})();
