const PetCart = (() => {

  function getProductById(data, id) {
    return data.products.products.find(p => p.id === id) || null;
  }

  function bestPrice(data, productId) {
    let best = null;
    for (const s of data.pricebook.priceBook) {
      const it = s.items.find(x => x.productId === productId);
      if (!it) continue;
      const finalPrice = it.promo?.type === "percent"
        ? Math.round(it.price * (1 - it.promo.value/100))
        : it.price;

      if (!best || finalPrice < best.price) best = { shopId: s.shopId, price: finalPrice };
    }
    return best;
  }

  async function init(data, state, Store, formatVND) {
    const cartList = document.getElementById("cartList");
    const cartTotal = document.getElementById("cartTotal");

    const btnGo = document.getElementById("btnGo");
    const btnShip = document.getElementById("btnShip");
    const paymentBox = document.getElementById("paymentBox");
    const btnBookShipper = document.getElementById("btnBookShipper");
    const shipResult = document.getElementById("shipResult");

    function computeTotal() {
      let total = 0;
      for (const c of state.cart) {
        const b = bestPrice(data, c.productId);
        total += (b?.price || 0) * c.qty;
      }
      return total;
    }

    function render() {
      const total = computeTotal();
      cartTotal.textContent = formatVND(total);

      if (!state.cart.length) {
        cartList.innerHTML = `<div class="metaPill">Giỏ hàng đang trống. Hãy sang tab Mua sắm để thêm sản phẩm.</div>`;
        return;
      }

      cartList.innerHTML = state.cart.map(c => {
        const p = getProductById(data, c.productId);
        const b = bestPrice(data, c.productId);
        return `
          <div class="card cartItem" data-id="${c.productId}">
            <div>
              <div class="name">${p ? p.name : c.productId}</div>
              <div class="small">${p?.brand || ""} • ${b ? formatVND(b.price) : "N/A"}</div>
            </div>
            <div class="qty">
              <button class="dec">−</button>
              <div style="min-width:24px; text-align:center; font-weight:950">${c.qty}</div>
              <button class="inc">＋</button>
              <button class="rm" title="remove">✕</button>
            </div>
          </div>
        `;
      }).join("");
    }

    function save() {
      Store.set("cart", state.cart);
      render();
    }

    function addToCart(productId, qty=1) {
      const found = state.cart.find(x => x.productId === productId);
      if (found) found.qty += qty;
      else state.cart.push({ productId, qty });
      save();
    }

    cartList.addEventListener("click", (e) => {
      const card = e.target.closest(".cartItem");
      if (!card) return;
      const id = card.dataset.id;
      const item = state.cart.find(x => x.productId === id);
      if (!item) return;

      if (e.target.closest(".inc")) item.qty++;
      if (e.target.closest(".dec")) item.qty = Math.max(1, item.qty - 1);
      if (e.target.closest(".rm")) state.cart = state.cart.filter(x => x.productId !== id);

      save();
    });

    btnGo.addEventListener("click", () => {
      if (!state.cart.length) return alert("Giỏ hàng trống!");
      // GO: jump to map & route to nearest shop
      const shops = data.places.places.filter(p => p.type === "Shop");
      if (!shops.length) return alert("Không có shop trong dữ liệu.");
      alert("GO: App sẽ chuyển sang Map và dẫn bạn đến shop gần nhất (red path).");
      document.querySelector('[data-tab="mapTab"]').click();
      // set need Shop and draw nearest
      state.need = "Shop";
      Store.set("need", "Shop");
      window.PN_Map?.updateNearestPath();
    });

    btnShip.addEventListener("click", () => {
      if (!state.cart.length) return alert("Giỏ hàng trống!");
      paymentBox.classList.remove("hidden");
      shipResult.textContent = "";
    });

    btnBookShipper.addEventListener("click", () => {
      const addr = document.getElementById("shipAddress").value.trim();
      if (!addr) return alert("Nhập địa chỉ nhận!");
      const total = computeTotal();
      const fee = state.tier === "PREMIUM" ? 12000 : 22000; // demo perk
      shipResult.textContent = `✅ Đã book shipper (demo). Tổng: ${formatVND(total)} • Phí ship: ${formatVND(fee)} • ETA: 25–45 phút`;
    });

    render();

    return { addToCart, render };
  }

  return { init };
})();
