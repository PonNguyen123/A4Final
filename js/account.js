const PetAccount = (() => {
  async function init(state, Store) {
    const tierNow = document.getElementById("tierNow");
    const buttons = [...document.querySelectorAll(".tierBtn")];

    function render() {
      tierNow.textContent = `Gói hiện tại: ${state.tier}`;
    }

    buttons.forEach(btn => btn.addEventListener("click", () => {
      const tier = btn.dataset.tier;
      state.tier = tier;
      Store.set("tier", tier);
      render();
      alert(`Đã chọn gói: ${tier} (demo)`);
    }));

    render();
    return {};
  }

  return { init };
})();
