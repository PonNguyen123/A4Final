const PetMap = (() => {

  function haversine(a, b) {
    const R = 6371;
    const dLat = (b.lat - a.lat) * Math.PI/180;
    const dLng = (b.lng - a.lng) * Math.PI/180;
    const s1 = Math.sin(dLat/2), s2 = Math.sin(dLng/2);
    const c = s1*s1 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*s2*s2;
    return 2*R*Math.asin(Math.sqrt(c));
  }

  async function osrmRoute(from, to) {
    // OSRM public server (demo). You can switch to your own server later.
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("OSRM route failed");
    const json = await res.json();
    const coords = json.routes?.[0]?.geometry?.coordinates || [];
    return coords.map(c => [c[1], c[0]]);
  }

  async function init(data, state, Store, formatVND, refreshSavedUI) {
    const mapInfo = document.getElementById("mapInfo");
    const gpsStatus = document.getElementById("gpsStatus");

    // default center = HCM
    const map = L.map("map", { zoomControl: false }).setView([10.7769, 106.7009], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(map);

    // markers
    const markerLayer = L.layerGroup().addTo(map);
    let userMarker = null;
    let destMarker = null;

    // route layers
    let yellowBlue = null, yellowRed = null;
    let blueRoute = null, redRoute = null;

    // Destination memory
    let destination = null;

    // Helpers
    function setGPSUI(ok) {
      gpsStatus.textContent = ok ? "GPS: đã bật" : "GPS: chưa bật";
    }

    function invalidate() {
      setTimeout(() => map.invalidateSize(), 50);
    }

    function clearRoutes() {
      [yellowBlue, yellowRed, blueRoute, redRoute].forEach(l => { if (l) map.removeLayer(l); });
      yellowBlue = yellowRed = blueRoute = redRoute = null;
    }

    function polyYellow(latlngs) {
      // thicker underlay
      return L.polyline(latlngs, {
        color: "#f3c546",
        weight: 14,
        opacity: 0.45,
        lineCap: "round"
      }).addTo(map);
    }

    function polyRoute(latlngs, color, weight) {
      return L.polyline(latlngs, {
        color,
        weight,
        opacity: 0.95,
        lineCap: "round"
      }).addTo(map);
    }

    function placeMarkers() {
      markerLayer.clearLayers();

      // show ALL places
      data.places.places.forEach(p => {
        const icon = p.type === "Shop" ? "🛍️" : p.type === "Vet" ? "🏥" : "🏨";
        const m = L.marker([p.geo.lat, p.geo.lng], {
          title: p.name
        }).addTo(markerLayer);

        m.bindPopup(`
          <div style="font-weight:900">${icon} ${p.name}</div>
          <div style="opacity:.8">${p.address}</div>
          <div style="opacity:.8">${p.hours?.monSun || p.hours?.monSat || ""}</div>
        `);
      });

      if (state.gps.ok) {
        userMarker = L.marker([state.gps.lat, state.gps.lng]).addTo(markerLayer)
          .bindPopup("📍 Bạn đang ở đây");
      }
      if (destination) {
        destMarker = L.marker([destination.lat, destination.lng]).addTo(markerLayer)
          .bindPopup(`🎯 ${destination.name}`);
      }
    }

    function nearestPlace(type) {
      if (!state.gps.ok) return null;
      const user = { lat: state.gps.lat, lng: state.gps.lng };
      const list = data.places.places.filter(p => p.type === type);

      let best = null;
      for (const p of list) {
        const d = haversine(user, { lat: p.geo.lat, lng: p.geo.lng });
        if (!best || d < best.d) best = { p, d };
      }
      return best?.p || null;
    }

    async function drawBlueToDestination() {
      if (!state.gps.ok || !destination) return;
      clearRoutes();

      mapInfo.textContent = "Đang tính đường...";

      const from = { lat: state.gps.lat, lng: state.gps.lng };
      const to = { lat: destination.lat, lng: destination.lng };

      const latlngs = await osrmRoute(from, to);

      yellowBlue = polyYellow(latlngs);
      blueRoute = polyRoute(latlngs, "#2b6be0", 6);

      mapInfo.textContent = `Blue path: GPS → ${destination.name}`;
    }

    async function drawRedToNearestNeed() {
      if (!state.gps.ok) return;

      const type = state.need; // Shop | Vet | PetHub
      const target = nearestPlace(type);
      if (!target) return;

      const from = { lat: state.gps.lat, lng: state.gps.lng };
      const to = { lat: target.geo.lat, lng: target.geo.lng };

      const latlngs = await osrmRoute(from, to);

      yellowRed = polyYellow(latlngs);
      redRoute = polyRoute(latlngs, "#e04b4b", 6);

      mapInfo.textContent = `Red path: GPS → nearest ${type} (${target.name})`;
    }

    async function updateNearestPath() {
      // keep destination route if exists, but redraw red route
      if (blueRoute || yellowBlue) {
        // keep blue, only redraw red
        [yellowRed, redRoute].forEach(l => { if (l) map.removeLayer(l); });
        yellowRed = redRoute = null;
      }
      if (state.gps.ok) await drawRedToNearestNeed();
    }

    function guessCityId(lat, lng) {
      // nearest among HCM/HN/DN centers
      const centers = data.places.cities.map(c => ({ ...c, lat: c.center.lat, lng: c.center.lng }));
      let best = null;
      for (const c of centers) {
        const d = haversine({ lat, lng }, { lat: c.lat, lng: c.lng });
        if (!best || d < best.d) best = { id: c.id, d };
      }
      return best?.id || "HCM";
    }

    function setDestination(obj, fromSaved = false) {
      destination = obj;
      placeMarkers();

      // auto save if not from saved list
      if (!fromSaved && obj?.name) {
        // only save when user taps save button, not auto
      }

      if (state.gps.ok) {
        drawBlueToDestination().then(() => updateNearestPath());
      } else {
        mapInfo.textContent = `Đã chọn điểm đến: ${obj.name}. Hãy bật GPS để vẽ đường.`;
      }

      map.setView([obj.lat, obj.lng], Math.max(map.getZoom(), 14));
    }

    // Vietnam-only suggestions (from vn_suggestions + app places)
    function buildSuggestionPool() {
      const pool = [];

      // vn suggestions landmarks
      data.vnSuggest.items.forEach(i => {
        pool.push({
          kind: "Destination",
          name: i.name,
          cityId: i.cityId,
          lat: i.lat,
          lng: i.lng,
          meta: `${i.cityId} • ${i.tags.join(", ")}`
        });
      });

      // app places (shops/vets/hubs)
      data.places.places.forEach(p => {
        pool.push({
          kind: p.type,
          name: p.name,
          cityId: p.cityId,
          lat: p.geo.lat,
          lng: p.geo.lng,
          meta: `${p.cityId} • ${p.type} • ${p.address}`
        });
      });

      return pool;
    }

    const pool = buildSuggestionPool();
    const whereInput = document.getElementById("whereInput");
    const suggestList = document.getElementById("suggestList");
    const btnSavePlace = document.getElementById("btnSavePlace");

    function showSuggest(items) {
      if (!items.length) {
        suggestList.classList.remove("show");
        suggestList.innerHTML = "";
        return;
      }
      suggestList.classList.add("show");
      suggestList.innerHTML = items.slice(0, 8).map(i => `
        <div class="suggestItem" data-lat="${i.lat}" data-lng="${i.lng}" data-name="${i.name}" data-city="${i.cityId}">
          <div style="font-weight:900">${i.name}</div>
          <div class="small">${i.meta}</div>
        </div>
      `).join("");
    }

    whereInput.addEventListener("input", () => {
      const q = whereInput.value.trim().toLowerCase();
      if (!q) return showSuggest([]);
      const items = pool.filter(p => p.name.toLowerCase().includes(q));
      showSuggest(items);
    });

    suggestList.addEventListener("click", (e) => {
      const item = e.target.closest(".suggestItem");
      if (!item) return;
      const lat = Number(item.dataset.lat);
      const lng = Number(item.dataset.lng);
      const name = item.dataset.name;
      const cityId = item.dataset.city;

      whereInput.value = name;
      showSuggest([]);
      setDestination({ name, lat, lng, cityId });
    });

    btnSavePlace.addEventListener("click", () => {
      if (!destination) {
        // allow saving typed destination if it matches suggestion
        const q = whereInput.value.trim().toLowerCase();
        const match = pool.find(p => p.name.toLowerCase() === q);
        if (!match) {
          mapInfo.textContent = "Chọn 1 gợi ý VN trước rồi hãy lưu.";
          return;
        }
        setDestination({ name: match.name, lat: match.lat, lng: match.lng, cityId: match.cityId });
      }

      const exists = state.savedPlaces.some(p => p.name === destination.name);
      if (!exists) {
        state.savedPlaces.push({ name: destination.name, lat: destination.lat, lng: destination.lng, cityId: destination.cityId });
        Store.set("savedPlaces", state.savedPlaces);
        refreshSavedUI();
      }
      mapInfo.textContent = `Đã lưu: ${destination.name}`;
    });

    // Buttons
    document.getElementById("zoomIn").addEventListener("click", () => map.zoomIn());
    document.getElementById("zoomOut").addEventListener("click", () => map.zoomOut());

    document.getElementById("targetGps").addEventListener("click", () => {
      if (!state.gps.ok) return (mapInfo.textContent = "Chưa có GPS. Hãy bật GPS.");
      map.setView([state.gps.lat, state.gps.lng], Math.max(map.getZoom(), 15));
      mapInfo.textContent = "Đã đưa GPS vào trung tâm.";
    });

    const mapWrap = document.getElementById("mapWrap");
    const btnToFull = document.getElementById("toFull");
    const btnFromFull = document.getElementById("fromFull");
    btnToFull.addEventListener("click", () => {
      mapWrap.classList.add("fullscreen");
      btnToFull.classList.add("hidden");
      btnFromFull.classList.remove("hidden");
      invalidate();
    });
    btnFromFull.addEventListener("click", () => {
      mapWrap.classList.remove("fullscreen");
      btnFromFull.classList.add("hidden");
      btnToFull.classList.remove("hidden");
      invalidate();
    });

    document.getElementById("emergency").addEventListener("click", async () => {
      if (!state.gps.ok) return (mapInfo.textContent = "Chưa có GPS. Hãy bật GPS.");
      const user = { lat: state.gps.lat, lng: state.gps.lng };
      const vets = data.places.places.filter(p => p.type === "Vet" && p.emergency);
      let best = null;
      for (const v of vets) {
        const d = haversine(user, { lat: v.geo.lat, lng: v.geo.lng });
        if (!best || d < best.d) best = { v, d };
      }
      if (!best) return (mapInfo.textContent = "Không tìm thấy thú y cấp cứu trong dữ liệu.");

      // draw route to emergency vet (red)
      const to = { lat: best.v.geo.lat, lng: best.v.geo.lng };
      const latlngs = await osrmRoute(user, to);

      // clear only red
      [yellowRed, redRoute].forEach(l => { if (l) map.removeLayer(l); });
      yellowRed = polyYellow(latlngs);
      redRoute = polyRoute(latlngs, "#e04b4b", 7);

      map.setView([to.lat, to.lng], 15);
      mapInfo.textContent = `🚨 EMERGENCY → ${best.v.name}`;
    });

    async function requestGPS() {
      mapInfo.textContent = "Đang xin quyền GPS...";
      if (!navigator.geolocation) {
        mapInfo.textContent = "Thiết bị không hỗ trợ GPS.";
        setGPSUI(false);
        return;
      }

      navigator.geolocation.getCurrentPosition(async (pos) => {
        state.gps.lat = pos.coords.latitude;
        state.gps.lng = pos.coords.longitude;
        state.gps.ok = true;

        setGPSUI(true);
        placeMarkers();
        map.setView([state.gps.lat, state.gps.lng], 14);

        // auto draw red nearest
        await updateNearestPath();

        // if destination exists, draw blue
        if (destination) await drawBlueToDestination();

        mapInfo.textContent = "GPS đã bật. Bạn có thể tìm điểm đến.";
      }, (err) => {
        setGPSUI(false);
        mapInfo.textContent = "Bạn từ chối GPS. App vẫn chạy demo nhưng không vẽ đường theo bạn.";
        console.warn(err);
      }, { enableHighAccuracy: true, timeout: 12000 });
    }

    // initial markers
    placeMarkers();

    return {
      map,
      requestGPS,
      invalidate,
      setDestination,
      updateNearestPath
    };
  }

  return { init };
})();
