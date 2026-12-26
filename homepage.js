import { SORT_OPTIONS, budgetPresets, budgetValue, budgetError, selectedBudgetPreset, budgetSummary, rentalPeriod, filterHomeListings, sortHomeListings, locationSuggestions, locationQuery, budgetKind, priceForMonthly, monthlyForPrice, comparisonPriceLKR } from "./homepage-search.js?v=20261126-q1";
import { createOwnerFeed, createSavedButton, showListings, scrollToSection, openSaved } from "./owner-listings-feed.js?v=20261228-ag3";
import { createAgencyPage } from "./agency-page.js?v=20261228-ag3";
import { createAgentProfiles } from "./agent-profiles.js?v=20261228-ag3";
import { AgentChip } from "./agent-chip.js?v=20261228-ag3";
import { riseWhenSeen } from "./deed-art.js?v=20261223-nl1";
// Homepage presentation only. Marketplace state, routes and integrations remain in app.js.
/** Whether an agent sign-in is saved in this browser (agent-portal.js owns the value). */
function agentSignedIn() {
  try { return !!(localStorage.getItem("dwellhunt_agent_session") || sessionStorage.getItem("dwellhunt_agent_session")); } catch { return false; }
}
export function createHomepage(
  React,
  useMarketplace,
  defaults,
  OriginalBrand,
  formatPrice,
) {
  const h = React.createElement;
  const OwnerFeed = createOwnerFeed(React);
  const SavedButton = createSavedButton(React);
  const { AgentStrip, AgentProfileOverlay } = createAgentProfiles(React);
  const AgencyPage = createAgencyPage(React);
  const labels = {
    apartment: "Apartments & Condominiums",
    villa: "Villas",
    mansion: "Mansions",
  };
  const residential = (p) =>
    p.country === "Sri Lanka" &&
    ["buy", "rent"].includes(p.purpose) &&
    Object.hasOwn(labels, p.category);
  const go = (store, view) => {
    store.setCurrentView(view);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const button = (text, onClick, className = "dh-button", props = {}) =>
    h("button", { type: "button", onClick, className, ...props }, text);
  function Header() {
    const store = useMarketplace();
    const [menuOpen, setMenuOpen] = React.useState(false);
    // The menu bar slides away while scrolling down and comes back on the first scroll up (never while the menu is open).
    const [hidden, setHidden] = React.useState(false);
    const [scrolled, setScrolled] = React.useState(false);
    React.useEffect(() => {
      let last = window.scrollY;
      const onScroll = () => {
        const y = window.scrollY;
        setScrolled(y > 60);
        if (y < 120 || y < last - 4) setHidden(false);
        else if (y > last + 4) setHidden(true);
        last = y;
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      return () => window.removeEventListener("scroll", onScroll);
    }, []);
    // Buy and Rent open the real owner and agent listings, filtered (top-bar review, 19 Dec 2026).
    // The same top bar shows on every page; items that live on the homepage switch to it first.
    const home = (then) => { if (store.currentView !== "home") go(store, "home"); if (then) then(); };
    const browse = (purpose) => home(() => showListings(purpose));
    const listProperty = () => go(store, "list-property");
    const signedIn = agentSignedIn(), burger = React.useRef(null), menu = React.useRef(null);
    // While the menu is open it pushes the page aside. Keyboard focus moves into it, and Escape puts it back on the button.
    React.useEffect(() => {
      document.documentElement.classList.toggle("dh-menu-open", menuOpen);
      if (!menuOpen) return undefined;
      menu.current?.querySelector("summary,button")?.focus({ preventScroll: true });
      const outside = (event) => { if (!event.target.closest("#dh-home-navigation,.dh-menu-button")) setMenuOpen(false); };
      const escape = (event) => { if (event.key === "Escape") { setMenuOpen(false); burger.current?.focus(); } };
      document.addEventListener("click", outside); document.addEventListener("keydown", escape);
      return () => { document.removeEventListener("click", outside); document.removeEventListener("keydown", escape); document.documentElement.classList.remove("dh-menu-open"); };
    }, [menuOpen]);
    return h(
      React.Fragment,
      null,
      h(
        "nav",
        {
          id: "dh-home-navigation",
          ref: menu,
          className: "dh-side-menu" + (menuOpen ? " is-open" : ""),
          inert: !menuOpen,
          "aria-label": "Main navigation",
          onClick: (event) => {
            if (event.target.closest("a,button")) setMenuOpen(false);
          },
        },
        h(AgentChip, { react: React, inMenu: true }),
        h("div", { className: "dh-side-links" },
          button("Buy", () => browse("buy"), "dh-side-link"),
          button("Rent", () => browse("rent"), "dh-side-link"),
          button("Find an agent", () => home(() => scrollToSection("dh-agents")), "dh-side-link"),
          button("List a property", listProperty, "dh-side-link"),
          h("a", { href: "#dh-journeys", className: "dh-side-link", onClick: (e) => { e.preventDefault(); home(() => scrollToSection("dh-journeys")); } }, "How it works"),
          button(signedIn ? "Agent portal" : "Agent sign in", () => {
            if (!agentSignedIn()) history.replaceState(null, "", "#agents=signin");
            go(store, "dashboard");
          }, "dh-side-link")),
      ),
      h(
        "header",
        { className: "dh-home-header dh-topbar" + (store.currentView === "home" ? " is-home" : "") + (scrolled ? " is-scrolled" : "") + (hidden && !menuOpen ? " dh-header-hidden" : ""), onFocus: () => setHidden(false) },
        h("button", { type: "button", ref: burger, className: "dh-menu-button", onClick: () => setMenuOpen((open) => !open),
          "aria-expanded": menuOpen, "aria-controls": "dh-home-navigation", "aria-label": menuOpen ? "Close menu" : "Open menu" },
          h("span", { className: "dh-menu-icon" + (menuOpen ? " is-open" : ""), "aria-hidden": "true" }, h("i"), h("i"))),
        h(
          "a",
          {
            href: "#dh-home",
            className: "dh-brand",
            onClick: (e) => { if (store.currentView !== "home") { e.preventDefault(); go(store, "home"); } },
            "aria-label": "DwellHunt home",
          },
          h(OriginalBrand),
        ),
        h("div", { className: "dh-bar-right" },
          h(AgentChip, { react: React }),
          h(SavedButton, { onOpen: () => home(openSaved) }),
          button("List a property", listProperty, "dh-line dh-bar-list")),
      ),
    );
  }
  function PropertyCard({ property: p }) {
    const store = useMarketplace();
    const [photo, setPhoto] = React.useState(0);
    const photos = p.images || [];
    const saved = store.isPropertySaved(p.id);
    const compared = store.comparePropertyIds.includes(p.id);
    const changePhoto = (direction) =>
      setPhoto((index) => (index + direction + photos.length) % photos.length);
    return h(
      "article",
      { className: "dh-property" },
      h(
        "div",
        { className: "dh-property-photo" },
        h("img", {
          src: photos[photo],
          alt: `${p.title} — photo ${photo + 1} of ${photos.length}`,
          loading: "lazy",
          width: 600,
          height: 450,
        }),
        h(
          "span",
          { className: "dh-purpose-badge" },
          p.purpose === "rent" ? "For rent" : "For sale",
        ),
        h(
          "div",
          { className: "dh-photo-actions" },
          button(
            "⇄",
            () => store.toggleCompareProperty(p.id),
            "dh-icon-button",
            { "aria-label": `Compare ${p.title}`, "aria-pressed": compared },
          ),
          button(
            saved ? "♥" : "♡",
            () => store.toggleSaveProperty(p.id),
            "dh-icon-button",
            { "aria-label": `Save ${p.title}`, "aria-pressed": saved },
          ),
        ),
        photos.length > 1 &&
          h(
            React.Fragment,
            null,
            button("‹", () => changePhoto(-1), "dh-photo-arrow dh-photo-prev", {
              "aria-label": `Previous photo of ${p.title}`,
            }),
            button("›", () => changePhoto(1), "dh-photo-arrow dh-photo-next", {
              "aria-label": `Next photo of ${p.title}`,
            }),
            h(
              "div",
              {
                className: "dh-photo-dots",
                role: "group",
                "aria-label": `Photos of ${p.title}`,
              },
              photos.map((_, index) =>
                button("", () => setPhoto(index), "dh-photo-dot", {
                  key: index,
                  "aria-label": `Photo ${index + 1} of ${p.title}`,
                  "aria-pressed": photo === index,
                }),
              ),
            ),
          ),
      ),
      h(
        "div",
        { className: "dh-property-body" },
        h(
          "div",
          { className: "dh-price-line" },
          h(
            "p",
            { className: "dh-price" },
            p.purpose === "rent" && !["month", "monthly"].includes(rentalPeriod(p))
              ? `${formatPrice(p.price, store.currency, "buy")} / ${{ weekly: "week", yearly: "year", quarterly: "quarter", nightly: "night", daily: "day" }[rentalPeriod(p)] || rentalPeriod(p)}`
              : formatPrice(p.price, store.currency, p.purpose),
          ),
          p.isNegotiable &&
            h("span", { className: "dh-negotiable" }, "Negotiable"),
        ),
        h(
          "h3",
          null,
          button(
            p.title,
            () => store.navigateToProperty(p.id),
            "dh-title-link",
          ),
        ),
        h(
          "p",
          { className: "dh-address" },
          [p.address, p.city].filter(Boolean).join(", "),
        ),
        // One quiet line of facts; agency, update date and loan estimate stay on the details page.
        h(
          "p",
          { className: "dh-property-facts", "aria-label": "Property details" },
          [p.bedrooms ? `${p.bedrooms} bed${p.bedrooms === 1 ? "" : "s"}` : "", p.bathrooms ? `${p.bathrooms} bath${p.bathrooms === 1 ? "" : "s"}` : "",
            p.floorAreaSqFt ? `${p.floorAreaSqFt.toLocaleString("en-US")} sq ft` : ""].filter(Boolean).join(" · "),
        ),
      ),
    );
  }
  const icon = (paths) => h("svg", { viewBox: "0 0 24 24", width: 26, height: 26, fill: "none", stroke: "currentColor", strokeWidth: 1.7,
    strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, paths.map((d, i) => h("path", { key: i, d })));
  // The sample video call and the safety line in "How it works" (decorative).
  const CALL_ICONS = {
    mic: ["M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M6 11a6 6 0 0 0 12 0", "M12 17v4"],
    camera: ["M3 7h12v10H3z", "M15 11l6-4v10l-6-4"],
    end: ["M3 14c5-5 13-5 18 0l-2 3-4-1.5v-2.5c-2-.7-4-.7-6 0v2.5L5 17z"],
    heart: ["M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z"],
    calendar: ["M4 6h16v14H4z", "M4 10.5h16", "M8 3v4", "M16 3v4"],
    done: ["M5 12.5l4.5 4.5L19 7.5"],
    back: ["M20 12H4", "M10 6l-6 6 6 6"],
    next: ["M4 12h16", "M14 6l6 6-6 6"],
  };
  /** What a buyer gets, as a row of picture cards: arrows on a computer, swipe on a phone. It never moves by itself. */
  function FeatureCards() {
    const row = React.useRef(null);
    const [ends, setEnds] = React.useState({ start: true, end: false });
    React.useEffect(() => {
      const el = row.current; if (!el) return undefined;
      const check = () => setEnds({ start: el.scrollLeft < 8, end: el.scrollLeft > el.scrollWidth - el.clientWidth - 8 });
      check(); el.addEventListener("scroll", check, { passive: true }); window.addEventListener("resize", check);
      return () => { el.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
    }, []);
    const move = (way) => {
      const el = row.current, cards = el.children, calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollBy({ left: way * (cards[1].offsetLeft - cards[0].offsetLeft), behavior: calm ? "auto" : "smooth" });
    };
    const arrow = (way, label, key, off) => h("button", { type: "button", "aria-label": label, disabled: off, onClick: () => move(way) }, icon(CALL_ICONS[key]));
    const card = (photo, top, title, text) => h("li", { className: "dh-feature", key: title },
      photo && h("img", { src: `./assets/feature-${photo}.webp`, alt: "", width: 590, height: 881, loading: "lazy" }), top,
      h("div", { className: "dh-feature-text" }, h("h3", null, title), h("p", null, text)));
    return h(React.Fragment, null,
      h("div", { className: "dh-how-head", "data-rise": "" },
        h("div", null, h("h2", { id: "dh-how-title" }, "See the home before you travel"), h("p", null, "Visit only the homes you like.")),
        h("div", { className: "dh-how-arrows" }, arrow(-1, "Previous card", "back", ends.start), arrow(1, "Next card", "next", ends.end))),
      h("ul", { className: "dh-how-row", ref: row, tabIndex: 0, "aria-label": "What DwellHunt gives you" },
        card("video",
          h("span", { className: "dh-feature-call", "aria-hidden": "true" }, ["mic", "camera", "end"].map(key => h("span", { key, className: "is-" + key }, icon(CALL_ICONS[key])))),
          "Look around on a live video call", "Get comfortable at home while the owner or agent walks you through."),
        card("people", null,
          "Your new home starts with a hello", "Like it on video? Visit in person and meet the owner or agent."),
        card("times", h("div", { className: "dh-feature-top dh-feature-panel", "aria-hidden": "true" },
          h("b", null, icon(CALL_ICONS.calendar), "Choose a day"),
          h("div", { className: "dh-feature-days" }, [["Thu", 14], ["Fri", 15], ["Sat", 16], ["Sun", 17], ["Mon", 18]].map(([day, date]) =>
            h("span", { key: day, className: day === "Sun" ? "is-picked" : "" }, h("small", null, day), date))),
          h("div", { className: "dh-feature-hours" }, ["9:00 am", "10:00 am", "2:00 pm"].map(time => h("span", { key: time, className: time === "10:00 am" ? "is-picked" : "" }, time))),
          h("p", { className: "dh-feature-chosen" }, icon(CALL_ICONS.camera), h("span", null, h("strong", null, "Video call"), "Sunday, 10:00 am"), icon(CALL_ICONS.done))),
          "Pick a time that suits you", "Many listings show free times. We email you when yours is confirmed."),
        card(null, h("div", { className: "dh-feature-pair", "aria-hidden": "true" },
          [["apartment", "City apartment", "2 bedrooms"], ["house", "Garden house", "3 bedrooms"]].map(([photo, name, rooms]) =>
            h("div", { key: photo }, h("img", { src: `./assets/saved-${photo}.webp`, alt: "", width: 300, height: 881, loading: "lazy" }),
              h("i", null, icon(CALL_ICONS.heart)), h("span", null, h("strong", null, name), rooms)))),
          "Keep your favourites together", "Tap the heart on any home you like. Find it again in Saved homes.")));
  }
  /** A few areas with real homes, as photo tiles: one tap narrows the listings to that area. */
  function AreaTiles({ inventory, onPick }) {
    const areas = [];
    for (const p of inventory) {
      if (!p.city || !(p.images || [])[0]) continue;
      const known = areas.find(a => a.city === p.city);
      if (known) known.count++; else areas.push({ city: p.city, photo: p.images[0], count: 1 });
    }
    const shown = areas.sort((a, b) => b.count - a.count).slice(0, 4);
    if (shown.length < 2) return null;
    return h("section", { className: "dh-section dh-areas", "aria-labelledby": "dh-areas-title" },
      h("h2", { id: "dh-areas-title", "data-rise": "" }, "Explore ", h("em", null, "by area")),
      h("div", { className: "dh-area-grid" }, shown.map(a => h("button", { key: a.city, type: "button", className: "dh-area-tile", onClick: () => onPick(a.city) },
        h("span", { className: "dh-drift" }, h("img", { src: a.photo, alt: "", loading: "lazy" })),
        h("span", { className: "dh-area-name" }, h("strong", null, a.city), h("small", null, `${a.count} home${a.count === 1 ? "" : "s"}`))))));
  }
  function ResultsBar({ id, count, sortBy, onSort, featured = false, purpose, shown = count, invalid = false }) {
    return h("div", { className: "dh-results-bar" },
      h("p", { role: "status", className: "dh-results-note", "aria-live": "polite" }, invalid ? "Correct the budget to see matching listings." :
        `${count} ${featured ? "featured" : "matching"} ${purpose === "rent" ? "rental" : "sale"} listing${count === 1 ? "" : "s"}${shown < count ? ` · showing ${shown}` : ""}${purpose === "rent" ? " · LKR/month comparison" : ""}`),
      h("label", { htmlFor: id, className: "dh-sort-control" }, "Sort by",
        h("select", { id, value: sortBy, onChange: event => onSort(event.target.value), "aria-label": featured ? "Sort featured properties by" : "Sort matching listings by" },
          SORT_OPTIONS.map(([value, label]) => h("option", { key: value, value }, label)))));
  }
  function Home() {
    const store = useMarketplace();
    const [purpose, setPurpose] = React.useState("buy");
    const [location, setLocation] = React.useState("");
    const [minPrice, setMinPrice] = React.useState("");
    const [maxPrice, setMaxPrice] = React.useState("");
    const [budgetMode, setBudgetMode] = React.useState("total");
    const kind = budgetKind(purpose, budgetMode);
    const [bedrooms, setBedrooms] = React.useState("any");
    const [category, setCategory] = React.useState("apartment");
    const [sortBy, setSortBy] = React.useState("newest");
    const [savedOnly, setSavedOnly] = React.useState(false);
    const inventory = store.properties.filter(residential);
    const types = ["all", ...Object.keys(labels)];
    const available = inventory.filter((p) => p.purpose === purpose);
    const cities = [...new Set(available.map((p) => p.city))].sort();
    const budgetProblem = budgetError(minPrice, maxPrice, kind);
    const activePreset = selectedBudgetPreset(minPrice, maxPrice, kind);
    const shown = sortHomeListings(filterHomeListings(inventory, {
      purpose, budgetMode, category, location, minPrice, maxPrice, bedrooms, savedOnly,
    }, store.isPropertySaved), sortBy);
    const savedCount = inventory.filter((p) => store.isPropertySaved(p.id)).length;
    // The advanced search filters by total price, so a monthly budget is converted to the matching price range.
    const totalBudget = value => { const v = budgetValue(value, kind); return v === null || kind !== "monthly" ? v : Math.round(priceForMonthly(v)); };
    const toListings = () => document.getElementById("dh-listings")?.scrollIntoView({ behavior: "smooth", block: "start" });
    const search = (event, advanced = false) => {
      event.preventDefault();
      if (budgetProblem) return;
      store.setFilters({
        ...defaults, purpose, location: locationQuery(location),
        minPrice: totalBudget(minPrice), maxPrice: totalBudget(maxPrice),
        bedrooms, category, sortBy,
      });
      if (advanced) go(store, "search");
      else toListings();
    };
    const resetAll = () => {
      setLocation(""); setMinPrice(""); setMaxPrice(""); setBedrooms("any"); setBudgetMode("total");
      setCategory("apartment"); setSavedOnly(false); setSortBy("newest");
    };
    const select = (id, title, value, onChange, options) =>
      h("label", { htmlFor: id }, title,
        h("select", { id, value, "aria-label": title, onChange: (e) => onChange(e.target.value) },
          options.map(([value, text, disabled = false]) => h("option", { key: value, value, disabled }, text))));
    const budgetLabel = kind === "rent" ? "Budget · LKR thousands / month" : kind === "monthly" ? "Monthly payment · LKR thousands" : "Budget · LKR millions";
    // Blocks fade up when first seen, and the big photos move a little slower than the page.
    const page = React.useRef(null);
    React.useEffect(() => riseWhenSeen(page.current));
    React.useEffect(() => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
      const root = page.current, hero = root.querySelector(".dh-hero-photo"), title = root.querySelector(".dh-hero-title");
      let frame = 0;
      const paint = () => {
        frame = 0; const y = window.scrollY, vh = window.innerHeight;
        if (y < vh * 1.2) { hero.style.transform = `translateY(${y * 0.28 - vh * 0.02}px)`; title.style.transform = `translateY(${-y * 0.32}px)`; }
        root.querySelectorAll(".dh-drift > img").forEach((img) => {
          const box = img.parentElement.getBoundingClientRect(); if (box.bottom < -100 || box.top > vh + 100) return;
          img.style.transform = `translateY(${-Math.max(0, Math.min(1, (vh - box.top) / (vh + box.height))) * box.height * 0.24}px)`;
        });
      };
      const later = () => { frame = frame || requestAnimationFrame(paint); };
      window.addEventListener("scroll", later, { passive: true }); window.addEventListener("resize", later); paint();
      return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", later); window.removeEventListener("resize", later); };
    }, []);
    return h(
      "div",
      { id: "dh-home", className: "dh-home", ref: page },
      h("section", { className: "dh-hero", "aria-labelledby": "dh-motto" },
        h("img", {
          className: "dh-hero-photo",
          src: "./assets/colombo-home-hero.webp",
          alt: "A happy couple and their agent in a bright Colombo apartment at sunset, looking out at the skyline and the Lotus Tower",
          fetchPriority: "high", width: 1672, height: 941,
        }),
        h("div", { className: "dh-hero-content" },
          h("div", { className: "dh-hero-title" },
            h("h1", { id: "dh-motto" }, h("span", null, h("b", null, "A Higher")), " ", h("span", null, h("b", null, "Way Home"))),
            h("p", { className: "dh-intro" }, "Verified apartments and homes in Sri Lanka, starting with Colombo.")),
          h("form", { className: "dh-home-search", onSubmit: search, "aria-label": "Find a home" },
            h("div", { className: "dh-mode", role: "group", "aria-label": "Buy or rent" },
              ["buy", "rent"].map((mode) => button(mode === "buy" ? "Buy" : "Rent", () => {
                setPurpose(mode); setMinPrice(""); setMaxPrice(""); setLocation("");
              }, "dh-mode-button", { key: mode, "aria-pressed": purpose === mode }))),
            h("div", { className: "dh-search-row" },
              h("label", { htmlFor: "dh-location" }, "Location",
                h("input", { id: "dh-location", type: "search", value: location, list: "dh-location-options", autoComplete: "off", maxLength: 80,
                  placeholder: "Colombo 07, Rajagiriya…", "aria-label": "Location", onChange: (event) => setLocation(event.target.value) }),
                h("datalist", { id: "dh-location-options" }, locationSuggestions(cities).map((place) => h("option", { key: place, value: place })))),
              select("dh-beds", "Bedrooms", bedrooms, setBedrooms, [["any", "Any"], ["1", "1+"], ["2", "2+"], ["3", "3+"], ["4", "4+"]]),
              h("button", { type: "submit", className: "dh-button dh-search-submit", disabled: !!budgetProblem },
                budgetProblem ? "Check budget" : "Search")),
            h("div", { className: "dh-budget-presets", role: "group", "aria-label": budgetLabel },
              budgetPresets(kind).map(preset => button(preset.label, () => {
                const on = activePreset === preset.id; setMinPrice(on ? "" : preset.min); setMaxPrice(on ? "" : preset.max);
              }, "dh-chip", { key: preset.id, "aria-pressed": activePreset === preset.id }))),
            budgetProblem && h("p", { id: "dh-budget-error", className: "dh-budget-error", role: "alert" }, budgetProblem),
            // Everything a careful searcher may want, out of the way until asked for.
            h("details", { className: "dh-more-filters" },
              h("summary", null, "More filters"),
              h("div", { className: "dh-more-filters-body" },
                select("dh-type", "Property type", category, setCategory, types.map((key) => {
                  const supported = key === "all" || key === "apartment" || inventory.some((p) => p.category === key);
                  return [key, (key === "all" ? "All residential homes" : labels[key]) + (supported ? "" : " · no listings yet"), !supported];
                })),
                purpose === "buy" && h("div", { className: "dh-budget-mode", role: "group", "aria-label": "Budget type" },
                  [["total", "Total price"], ["monthly", "Monthly payment"]].map(([mode, label]) => button(label, () => { setBudgetMode(mode); setMinPrice(""); setMaxPrice(""); },
                    "dh-chip", { key: mode, "aria-pressed": budgetMode === mode }))),
                h("fieldset", { className: "dh-price-range", "aria-describedby": budgetProblem ? "dh-budget-error" : "dh-budget-summary" },
                  h("legend", null, budgetLabel),
                  h("div", { className: "dh-price-controls" },
                    h("div", null, h("label", { htmlFor: "dh-min-price" }, "Minimum"),
                      h("input", { id: "dh-min-price", type: "number", min: 0, step: "any", inputMode: "decimal", value: minPrice, placeholder: "Any",
                        "aria-invalid": !!budgetProblem, onChange: e => setMinPrice(e.target.value) })),
                    h("div", null, h("label", { htmlFor: "dh-max-price" }, "Maximum"),
                      h("input", { id: "dh-max-price", type: "number", min: 0, step: "any", inputMode: "decimal", value: maxPrice, placeholder: "Any",
                        "aria-invalid": !!budgetProblem, onChange: e => setMaxPrice(e.target.value) }))),
                  h("output", { id: "dh-budget-summary", className: "dh-search-note", "aria-live": "polite", "aria-atomic": true }, budgetSummary(minPrice, maxPrice, kind))),
                kind === "monthly" && h("p", { className: "dh-search-note" }, "Estimated home-loan payment with 20% down, 12% interest over 20 years. A rough guide, not a loan offer."),
                purpose === "rent" && h("p", { className: "dh-search-note" }, "Prices compare per month. Short stays need the owner or agency to confirm dates."),
                h("div", { className: "dh-more-actions" },
                  button(`Saved only (${savedCount})`, () => setSavedOnly((value) => !value), "dh-chip", { "aria-pressed": savedOnly }),
                  button("Map & advanced search", event => search(event, true), "dh-chip", { disabled: !!budgetProblem }),
                  button("Reset", resetAll, "dh-chip"))))))),
      h(OwnerFeed),
      h(AreaTiles, { inventory: available, onPick: (city) => { setLocation(city); setCategory("all"); setTimeout(toListings, 0); } }),
      h("section", { className: "dh-section", id: "dh-listings", "aria-labelledby": "dh-listings-title" },
        h("div", { className: "dh-section-heading" },
          h("h2", { id: "dh-listings-title" }, purpose === "rent" ? "Homes to rent" : "Homes for sale")),
        h(ResultsBar, { id: "dh-sort", count: shown.length, sortBy, onSort: setSortBy, purpose, invalid: !!budgetProblem }),
        h("div", { className: "dh-property-grid" }, shown.map((p) => h(PropertyCard, { key: p.id, property: p }))),
        !shown.length && h("p", { className: "dh-empty" },
          budgetProblem ? "Correct the budget above to view matching homes." : "No homes match yet. Try another area or budget.",
          " ", button("Clear filters", resetAll, "dh-text-button")),
        store.comparePropertyIds.length > 0 && button("Open comparison", () => go(store, "compare"))),
      h("section", { className: "dh-section dh-how", id: "dh-journeys", "aria-labelledby": "dh-how-title" },
        h(FeatureCards),
        h("div", { className: "dh-how-foot" },
          h("p", null, h("b", null, "How it works:"), " find a home, see it on video, then visit the one you like."),
          button("Find a home", () => scrollToSection(document.getElementById("dh-owner-listings") ? "dh-owner-listings" : "dh-listings"), "dh-line"))),
      h("section", { className: "dh-owners dh-how-owners", "aria-labelledby": "dh-owners-title" },
        h("div", { className: "dh-drift is-tall" }, h("img", { src: "https://images.unsplash.com/photo-1668957065301-bc8cc8691c5f?auto=format&fit=crop&w=1100&q=80", alt: "", loading: "lazy" })),
        h("div", { className: "dh-drift is-small" }, h("img", { src: "./assets/owner-keys.webp", alt: "An agent handing house keys to a home owner beside a small model house", loading: "lazy" })),
        h("div", { className: "dh-owners-text", "data-rise": "" },
          h("h2", { id: "dh-owners-title" }, "List ", h("em", null, "your property")),
          h("p", null, "Own a home or work as an agent?"),
          button("List a property", () => go(store, "list-property"), "dh-line"))),
      h(AgentStrip),
      h(AgentProfileOverlay),
      h(AgencyPage),
      h("section", { className: "dh-vision", "aria-label": "Our vision and mission" },
        h("div", { "data-rise": "" }, h("h2", null, "Our vision"),
          h("p", null, "To become Sri Lanka’s No.\u00a01 property marketplace.")),
        h("div", { "data-rise": "" }, h("h2", null, "Our mission"),
          h("p", null, "To connect people with the right homes through accurate listings, thoughtful guidance and seamless property journeys.")))
    );
  }
  /** Currency for the sample homes (real listings show their own price in LKR). Moved from the top bar. */
  function FooterCurrency() {
    const store = useMarketplace();
    return h("label", { className: "dh-footer-currency" }, "Show sample prices in ",
      h("select", { "aria-label": "Display currency", value: store.currency, onChange: (e) => store.setCurrency(e.target.value), className: "dh-currency" },
        ["LKR", "USD", "AED", "GBP"].map((code) => h("option", { key: code, value: code }, code))));
  }
  function Footer() {
    const store = useMarketplace();
    const home = (then) => { if (store.currentView !== "home") go(store, "home"); then(); };
    return h(
      "footer",
      { className: "dh-home-footer" },
      h("img", { className: "dh-footer-photo", src: "./assets/feature-video.webp", alt: "", width: 590, height: 881, loading: "lazy" }),
      h("div", { className: "dh-footer-main" },
      h("div", { className: "dh-footer-brand" }, h("strong", null, "DwellHunt"), h("span", null, "A Higher Way Home."), h("span", null, "Thoughtful property search for Sri Lanka")),
      h("nav", { "aria-label": "Homes" }, h("h2", null, "Homes"),
        button("Buy", () => home(() => showListings("buy")), "dh-footer-link"), button("Rent", () => home(() => showListings("rent")), "dh-footer-link"),
        button("List a property", () => go(store, "list-property"), "dh-footer-link")),
      h("nav", { "aria-label": "Help" }, h("h2", null, "Help"),
        h("a", { href: "#dh-journeys", className: "dh-footer-link", onClick: (e) => { e.preventDefault(); home(() => scrollToSection("dh-journeys")); } }, "How it works"),
        h("a", { href: "./guides/", className: "dh-footer-link" }, "Renting & buying guides"),
        h("a", { href: "./privacy.html", className: "dh-footer-link" }, "Privacy Policy")),
      // DwellHunt's own social pages (opened in a new tab).
      h("nav", { className: "dh-footer-social", "aria-label": "DwellHunt on social media" }, h("h2", null, "Social"),
        h("a", { href: "https://www.instagram.com/dwellhunt/", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on Instagram" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: 2 },
            h("rect", { x: 3, y: 3, width: 18, height: 18, rx: 5 }), h("circle", { cx: 12, cy: 12, r: 4 }), h("circle", { cx: 17.5, cy: 6.5, r: 1, fill: "currentColor", stroke: "none" })),
          "Instagram"),
        h("a", { href: "https://www.facebook.com/DwellHunt", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on Facebook" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "currentColor" },
            h("path", { d: "M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8.1v3h2.5V21h2.9z" })),
          "Facebook")),
      h(FooterCurrency),
      h("small", { className: "dh-footer-note" }, "DwellHunt checks who is listing a property but does not guarantee title, boundaries or approvals. Before paying any money, have a lawyer check the deed and do a title search.")),
    );
  }
  return { Header, Home, Footer };
}
