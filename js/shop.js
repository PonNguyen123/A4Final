const PetShop = (() => {

  function randomDemoStats(productId) {
    // stable-ish demo values
    let seed = 0;
    for (let i=0;i<productId.length;i++) seed += productId.charCodeAt(i);
    const sold = 120 + (seed % 900);
    const rating = (38 + (seed % 12)) / 10; // 3.8 -> 4.9
    const protein = 18 + (seed % 16); // 18-33
    return { sold, rating: Math.min(4.9, rating), protein };
  }

  function bestPriceForProduct(pricebook, productId) {
    let best = null;
    for (const shop of pricebook.priceBook) {
      const found = shop.items.find(i => i.productId === productId);
      if (!found) continue;
      const finalPrice = found.promo?.type === "percent"
        ? Math.round(found.price * (1 - found.promo.value/100))
        : found.price;

      if (!best || finalPrice < best.price) {
        best = { shopId: shop.shopId, price: finalPrice, raw: found.price, promo: found.promo };
      }
    }
    return best;
  }

  function nearestShopId(places, gps) {
    if (!gps.ok) return null;
    const shops = places.places.filter(p => p.type === "Shop");
    let best = null;
    const toRad = x => x * Math.PI/180;
    const R = 6371;
    function dist(a,b){
      const dLat = toRad(b.lat-a.lat), dLng = toRad(b.lng-a.lng);
      const s1 = Math.sin(dLat/2), s2 = Math.sin(dLng/2);
      const c = s1*s1 + Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*s2*s2;
      return 2*R*Math.asin(Math.sqrt(c));
    }
    for (const s of shops) {
      const d = dist({lat:gps.lat,lng:gps.lng},{lat:s.geo.lat,lng:s.geo.lng});
      if (!best || d < best.d) best = { id: s.id, d };
    }
    return best?.id || null;
  }

  async function init(data, state, Store, formatVND) {
    const grid = document.getElementById("productGrid");
    const search = document.getElementById("shopSearch");
    const suggest = document.getElementById("shopSuggest");
    const filterSort = document.getElementById("filterSort");
    const filterPet = document.getElementById("filterPet");
    const btnCompareOpen = document.getElementById("btnCompareOpen");

    const compareModal = document.getElementById("compareModal");
    const compareGrid = document.getElementById("compareGrid");
    const compareClose = document.getElementById("compareClose");

    const petModal = document.getElementById("petModal");
    const btnPetProfile = document.getElementById("btnPetProfile");
    const petClose = document.getElementById("petClose");
    const petSave = document.getElementById("petSave");

    const petName = document.getElementById("petName");
    const petType = document.getElementById("petType");
    const petAge = document.getElementById("petAge");
    const petWeight = document.getElementById("petWeight");
    const petNote = document.getElementById("petNote");

    // preload profile
    if (state.petProfile) {
      petName.value = state.petProfile.name || "";
      petType.value = state.petProfile.type || "Cat";
      petAge.value = state.petProfile.age ?? "";
      petWeight.value = state.petProfile.weight ?? "";
      petNote.value = state.petProfile.note || "";
    }

    const productPool = data.products.products;

    function showSuggest(items) {
      if (!items.length) {
        suggest.classList.remove("show");
        suggest.innerHTML = "";
        return;
      }
      suggest.classList.add("show");
      suggest.innerHTML = items.slice(0, 8).map(p => `
        <div class="suggestItem" data-id="${p.id}">
          <div style="font-weight:900">${p.name}</div>
          <div class="small">${p.brand} • ${p.category} • ${p.size}</div>
        </div>
      `).join("");
    }

    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      if (!q) return showSuggest([]);
      const items = productPool.filter(p => (p.name + " " + p.brand + " " + p.category).toLowerCase().includes(q));
      showSuggest(items);
    });

    suggest.addEventListener("click", (e) => {
      const it = e.target.closest(".suggestItem");
      if (!it) return;
      const id = it.dataset.id;
      const p = productPool.find(x => x.id === id);
      if (!p) return;
      search.value = p.name;
      showSuggest([]);
      renderProducts();
    });

    filterSort.addEventListener("change", renderProducts);
    filterPet.addEventListener("change", renderProducts);

    function sortProducts(list) {
      const mode = filterSort.value;
      if (mode === "wallet") {
        return list.sort((a,b) => (a._bestPrice?.price ?? 1e18) - (b._bestPrice?.price ?? 1e18));
      }
      if (mode === "rating") return list.sort((a,b) => b._demo.rating - a._demo.rating);
      if (mode === "sold") return list.sort((a,b) => b._demo.sold - a._demo.sold);
      if (mode === "protein") return list.sort((a,b) => b._demo.protein - a._demo.protein);
      if (mode === "nearest") {
        // prioritize items available in nearest shop
        const nearId = nearestShopId(data.places, state.gps);
        return list.sort((a,b) => {
          const aNear = a._bestPrice?.shopId === nearId ? 0 : 1;
          const bNear = b._bestPrice?.shopId === nearId ? 0 : 1;
          if (aNear !== bNear) return aNear - bNear;
          return (a._bestPrice?.price ?? 1e18) - (b._bestPrice?.price ?? 1e18);
        });
      }
      return list;
    }

    function petMatch(petFilter, product) {
      if (petFilter === "All") return true;
      if (petFilter === "Both") return product.pet === "Both";
      return product.pet === petFilter || product.pet === "Both";
    }

    function renderProducts() {
      const q = search.value.trim().toLowerCase();
      const petFilter = filterPet.value;

      let list = productPool
        .map(p => ({
          ...p,
          _demo: randomDemoStats(p.id),
          _bestPrice: bestPriceForProduct(data.pricebook, p.id)
        }))
        .filter(p => petMatch(petFilter, p))
        .filter(p => !q || (p.name + " " + p.brand + " " + p.category + " " + p.size).toLowerCase().includes(q));

      // tiny “best for your pet” bias using profile (demo)
      if (state.tier === "PREMIUM" && state.petProfile) {
        list = list.sort((a,b) => {
          const aScore = scoreForProfile(a, state.petProfile);
          const bScore = scoreForProfile(b, state.petProfile);
          return bScore - aScore;
        });
      } else {
        list = sortProducts(list);
      }

      grid.innerHTML = list.map(p => {
        const love = state.favorites.includes(p.id);
        const inCompare = state.compare.includes(p.id);
        const price = p._bestPrice?.price ?? null;
        const shopName = p._bestPrice ? (data.places.places.find(x => x.id === p._bestPrice.shopId)?.name || "Shop") : "N/A";

        return `
          <div class="card" data-id="${p.id}">
            <div class="cardTop">
              <div>
                <div class="cardTitle">${p.name}</div>
                <div class="cardSub">${p.brand} • ${p.category} • ${p.size} • ${p.pet}</div>
              </div>
              <div style="text-align:right">
                <div style="font-weight:950">⭐ ${p._demo.rating.toFixed(1)}</div>
                <div class="cardSub">${p._demo.sold} đã bán</div>
              </div>
            </div>

            <div class="badges">
              <span class="badge">Protein ~${p._demo.protein}% (demo)</span>
              <span class="badge">Best shop: ${shopName}</span>
            </div>

            <div class="priceRow">
              <div class="price">${price ? formatVND(price) : "Chưa có giá"}</div>
              <div class="cardSub">${p._bestPrice?.promo ? "Có khuyến mãi" : "Giá thường"}</div>
            </div>

            <div class="cardSub" style="margin-top:8px">${p.description}</div>

            <div class="actions">
              <button class="iconBtn ghost loveBtn ${love ? "loveActive":""}">❤ Love</button>
              <button class="iconBtn ghost compareBtn">${inCompare ? "✓ Compare" : "+ Compare"}</button>
              <button class="iconBtn addBtn">＋ Cart</button>
            </div>

            <div class="cardSub" style="margin-top:8px">💬 Comment (demo): “Hàng ổn, giao nhanh.”</div>
          </div>
        `;
      }).join("");
    }

    function scoreForProfile(p, profile) {
      // demo scoring:
      // - kitten/puppy prefer lifeStage "Kitten/Puppy"
      // - higher protein for active dogs
      let s = 0;
      if (profile.type === "Dog" && p.pet === "Dog") s += 4;
      if (profile.type === "Cat" && p.pet === "Cat") s += 4;
      if (p.pet === "Both") s += 1;

      // age bias
      if (Number(profile.age) <= 1 && /kitten|puppy/i.test(p.name)) s += 6;
      if (Number(profile.age) >= 7 && /senior/i.test(p.name)) s += 6;

      // price friendliness
      s += Math.max(0, 6 - Math.min(6, (p._bestPrice?.price || 500000) / 120000));
      // protein
      s += (p._demo?.protein || 0) / 10;
      return s;
    }

    // card actions
    grid.addEventListener("click", (e) => {
      const card = e.target.closest(".card");
      if (!card) return;
      const id = card.dataset.id;

      if (e.target.closest(".loveBtn")) {
        const idx = state.favorites.indexOf(id);
        if (idx >= 0) state.favorites.splice(idx, 1);
        else state.favorites.push(id);
        Store.set("favorites", state.favorites);
        renderProducts();
        return;
      }

      if (e.target.closest(".compareBtn")) {
        const idx = state.compare.indexOf(id);
        if (idx >= 0) state.compare.splice(idx, 1);
        else {
          if (state.compare.length >= 3) return alert("Compare tối đa 3 sản phẩm.");
          state.compare.push(id);
        }
        Store.set("compare", state.compare);
        renderProducts();
        return;
      }

      if (e.target.closest(".addBtn")) {
        window.PN_Cart?.addToCart(id, 1);
        alert("Đã thêm vào giỏ!");
        return;
      }
    });

    // Compare modal
    btnCompareOpen.addEventListener("click", () => {
      if (state.compare.length < 2) return alert("Chọn ít nhất 2 sản phẩm để so sánh.");
      compareModal.classList.remove("hidden");
      renderCompare();
    });
    compareClose.addEventListener("click", () => compareModal.classList.add("hidden"));

    function renderCompare() {
      const ids = state.compare.slice(0, 3);
      const items = ids.map(id => productPool.find(p => p.id === id)).filter(Boolean).map(p => {
        const best = bestPriceForProduct(data.pricebook, p.id);
        const demo = randomDemoStats(p.id);
        return { p, best, demo };
      });

      compareGrid.innerHTML = items.map(x => `
        <div class="card">
          <div class="cardTitle">${x.p.name}</div>
          <div class="cardSub">${x.p.brand} • ${x.p.size}</div>
          <div class="badges">
            <span class="badge">⭐ ${x.demo.rating.toFixed(1)}</span>
            <span class="badge">${x.demo.sold} sold</span>
            <span class="badge">Protein ~${x.demo.protein}%</span>
          </div>
          <div class="priceRow">
            <div class="price">${x.best ? formatVND(x.best.price) : "N/A"}</div>
            <div class="cardSub">${x.best?.promo ? "Promo" : "Normal"}</div>
          </div>
          <div class="cardSub">${x.p.description}</div>
          <button class="iconBtn ghost" onclick="(function(){window.PN_Cart.addToCart('${x.p.id}',1); alert('Đã thêm vào giỏ!')})()">＋ Cart</button>
        </div>
      `).join("");
    }

    // Pet profile modal
    btnPetProfile.addEventListener("click", () => petModal.classList.remove("hidden"));
    petClose.addEventListener("click", () => petModal.classList.add("hidden"));
    petSave.addEventListener("click", () => {
      state.petProfile = {
        name: petName.value.trim(),
        type: petType.value,
        age: petAge.value ? Number(petAge.value) : null,
        weight: petWeight.value ? Number(petWeight.value) : null,
        note: petNote.value.trim()
      };
      Store.set("petProfile", state.petProfile);
      petModal.classList.add("hidden");
      alert("Đã lưu hồ sơ thú cưng!");
      renderProducts();
    });

    // initial
    renderProducts();

    return { renderProducts };
  }

  return { init };
})();
