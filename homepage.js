import { budgetPresets, budgetError, selectedBudgetPreset, budgetRows, locationSuggestions, locationQuery, budgetKind } from "./homepage-search.js?v=20261228-al2";
import { createOwnerFeed, createSavedButton, showListings, searchHomes, loadHomes, scrollToSection, openSaved } from "./owner-listings-feed.js?v=20261231-em1";
import { buyerPreview } from "./listing-preview.js?v=20261228-dv1";
import { createAgencyPage } from "./agency-page.js?v=20261229-cr1";
import { createAgentProfiles } from "./agent-profiles.js?v=20261229-sm1";
import { createWalk } from "./walk-card.js?v=20261231-pl1";
import { createVillaCard } from "./villa-card.js?v=20270101-duo2";
import { createProjectCard } from "./project-view.js?v=20261228-bm1";
import { AgentChip } from "./agent-chip.js?v=20261229-sm1";
import { riseWhenSeen, sized } from "./deed-art.js?v=20261223-nl1";
import { isSampleHomePhoto, samplePhoto } from "./sample-homes.js?v=20261231-wk5";
const homePhoto = (url, width) => isSampleHomePhoto(url) ? samplePhoto(url, width) : sized(url, width);
// Homepage presentation only. Marketplace state, routes and integrations remain in app.js.
/** Whether an agent sign-in is saved in this browser (agent-portal.js owns the value). */
function agentSignedIn() {
  try { return !!(localStorage.getItem("dwellhunt_agent_session") || sessionStorage.getItem("dwellhunt_agent_session")); } catch { return false; }
}
const DEVELOPER_CHAT = "https://wa.me/94770153678?text=Hi%20DwellHunt%2C%20I%27m%20a%20property%20developer.%20I%27d%20like%20to%20talk%20about%20my%20project.";
/** Opens the agent page: the application for a new agent, the sign-in for one this browser knows. */
const joinAsAgent = (open) => { if (location.hash.startsWith("#agents=")) history.replaceState(null, "", location.pathname + location.search); open(); };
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
  const { AgentProfileOverlay } = createAgentProfiles(React);
  const AgencyPage = createAgencyPage(React);
  const ProjectCard = createProjectCard(React);
  const VillaCard = createVillaCard(React);
  const { WalkCard } = createWalk(React);
  const labels = {
    apartment: "Apartments and condominiums", annex: "Annexes", villa: "Villas", mansion: "Mansions",
  };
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
          button("All homes", () => home(() => { location.hash = "homes"; }), "dh-side-link"),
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
        h(WalkCard, { key: "walk" }),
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
          [["apartment", "City apartment", "2 bedrooms"], ["house", "Garden villa", "3 bedrooms"]].map(([photo, name, rooms]) =>
            h("div", { key: photo }, h("img", { src: `./assets/saved-${photo}.webp`, alt: "", width: 300, height: 881, loading: "lazy" }),
              h("i", null, icon(CALL_ICONS.heart)), h("span", null, h("strong", null, name), rooms)))),
          "Keep your favourites together", "Tap the heart on any home you like. Find it again in Saved homes."),
        h(ProjectCard, { key: "project" })));
  }
  /** A few areas with real homes, as photo tiles: one tap narrows the listings to that area. */
  function AreaTiles({ inventory, onPick }) {
    const areas = [];
    for (const l of inventory) {
      const city = (l.location || {}).city, photo = ((l.photos || [])[0] || {}).url;
      if (!city || !photo) continue;
      const known = areas.find(a => a.city === city);
      if (known) known.count++; else areas.push({ city, photo, count: 1 });
    }
    const shown = areas.sort((a, b) => b.count - a.count).slice(0, 4);
    if (shown.length < 2) return null;
    return h("section", { className: "dh-section dh-areas", "aria-labelledby": "dh-areas-title" },
      h("h2", { id: "dh-areas-title", "data-rise": "" }, "Explore ", h("em", null, "by area")),
      h("div", { className: "dh-area-grid" }, shown.map(a => h("button", { key: a.city, type: "button", className: "dh-area-tile", onClick: () => onPick(a.city) },
        h("span", { className: "dh-drift" }, h("img", { src: homePhoto(a.photo, 700), alt: "", loading: "lazy" })),
        h("span", { className: "dh-area-name" }, h("strong", null, a.city), h("small", null, `${a.count} home${a.count === 1 ? "" : "s"}`))))));
  }
  /** How DwellHunt works for the people who list homes: pick who you are, see the steps in order and what you get. */
  const CLIENTS = [
    { id: "agents", name: "Agents", lead: "Know which buyer to call first.",
      steps: [["Apply once", "Send your details. DwellHunt checks them."], ["Add your homes", "Photos, a video and help with the description."], ["Get the enquiry", "It comes to you on Telegram and by email."],
        ["Reply on WhatsApp", "A message is ready. You only press send."], ["Agree a viewing", "The buyer picks one of your free times."]],
      gets: [["star", "Serious buyers shown first"], ["bell", "Reminders, so no buyer is forgotten"], ["video", "Video calls and visits"], ["globe", "Times shown in the buyer’s own time zone"], ["page", "Your own profile page"]] },
    { id: "agencies", name: "Agencies", lead: "One page for all your homes and agents.",
      steps: [["Fill in one form", "It takes about 5 minutes."], ["We check it", "DwellHunt looks at your details."], ["Your page goes live", "With your homes, agents and offices."], ["Buyers call you", "By phone or WhatsApp, directly."]],
      gets: [["home", "All your homes in one place"], ["people", "Each agent with their own homes"], ["phone", "Your own number, no one in between"], ["photo", "Photo stories from your agents"]] },
    { id: "developers", name: "Developers", soon: true, lead: "A page for your whole apartment project.",
      steps: [["Tell us about the project", "Floors, home types and prices."], ["We make the page", "With your plans and pictures."], ["Buyers choose a floor", "They see the plan and look around in 3D."], ["You get the enquiry", "It goes straight to your sales team."]],
      gets: [["tower", "Every floor and home type on one page"], ["plan", "Floor plans in 3D"], ["star", "The home each buyer asked about"], ["photo", "Your logo, pictures and video"]] },
    { id: "owners", name: "Owners", lead: "Sell your own home, or rent it out.",
      steps: [["Fill in 7 short steps", "Add your photos and price."], ["We call you", "DwellHunt checks you are the owner."], ["Your home goes live", "Buyers can ask about it."], ["Meet the right person", "Buyers meet you on video first. Renters contact you directly."]],
      gets: [["lock", "Selling: your number stays private, and DwellHunt checks enquiries"], ["star", "Renting out: renters call or WhatsApp you directly"], ["calendar", "You choose the times that suit you"]] },
  ];
  const CLIENT_ICONS = {
    star: ["M12 4l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.7-4.8 2.7 1-5.4-4-3.8 5.4-.7z"], bell: ["M6 16V11a6 6 0 0 1 12 0v5l2 2H4z", "M10 21h4"], video: CALL_ICONS.camera, calendar: CALL_ICONS.calendar,
    globe: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M3 12h18", "M12 3c3 3 3 15 0 18", "M12 3c-3 3-3 15 0 18"], page: ["M5 4h14v16H5z", "M9 9h6", "M9 13h6"], home: ["M4 11l8-7 8 7", "M6 10v10h12V10"],
    people: ["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M3 20c0-4 2.500-6 6-6s6 2 6 6", "M16 5a3 3 0 0 1 0 6", "M17 14c2.500.5 4 2.500 4 6"], phone: ["M6 3h4l1.500 5-2.500 1.500a12 12 0 0 0 5.500 5.500L16 12.500l5 1.500v4c0 1.500-1 3-3 3C10 21 3 14 3 6c0-2 1.500-3 3-3z"],
    photo: ["M4 5h16v14H4z", "M4 16l5-5 4 4 3-2 4 4"], tower: ["M7 21V4h10v17", "M4 21h16", "M10.500 8h3", "M10.500 12h3", "M10.500 16h3"], plan: ["M4 4h16v16H4z", "M4 12h7", "M11 4v5", "M11 15v5", "M15 12h5"], lock: ["M6 11h12v9H6z", "M8.500 11V8a3.500 3.500 0 0 1 7 0v3"],
  };
  function ClientWays({ store }) {
    const [at, setAt] = React.useState(0), tabs = React.useRef(null), c = CLIENTS[at];
    const keys = (e) => {
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!way) return;
      e.preventDefault(); const next = (at + way + CLIENTS.length) % CLIENTS.length; setAt(next); tabs.current.children[next].focus();
    };
    const link = (text, href, out = false) => h("a", { key: text, href, className: "dh-line", ...(out ? { target: "_blank", rel: "noopener noreferrer" } : {}) }, text);
    const actions = {
      agents: [button("Join as an agent", () => joinAsAgent(() => go(store, "dashboard")), "dh-pros-go", { key: "join" })],
      agencies: [h("a", { key: "join", href: "#agency=join", className: "dh-pros-go" }, "Register your agency"), link("See a sample page", "#agency=sample")],
      developers: [h("a", { key: "sample", href: "./project-sample.html", className: "dh-pros-go" }, "See a sample page"), h("a", { key: "talk", href: DEVELOPER_CHAT, target: "_blank", rel: "noopener noreferrer", className: "dh-line" }, "Talk to us on WhatsApp")],
      owners: [button("List your home", () => go(store, "list-property"), "dh-pros-go", { key: "list" })],
    };
    return h("section", { className: "dh-pros", id: "dh-pros", "aria-labelledby": "dh-pros-title" },
      h("div", { className: "dh-pros-head", "data-rise": "" },
        h("h2", { id: "dh-pros-title" }, "What DwellHunt does for you"),
        h("p", null, "Free for agents and agencies now, with no commission on your deals.")),
      h("div", { className: "dh-pros-tabs", role: "tablist", "aria-label": "Who are you?", ref: tabs, onKeyDown: keys }, CLIENTS.map((x, i) =>
        h("button", { key: x.id, type: "button", role: "tab", id: "dh-pros-" + x.id, "aria-selected": i === at, "aria-controls": "dh-pros-panel", tabIndex: i === at ? 0 : -1, onClick: () => setAt(i) }, x.name))),
      h("div", { className: "dh-pros-panel", role: "tabpanel", id: "dh-pros-panel", "aria-labelledby": "dh-pros-" + c.id, key: c.id },
        h("div", { className: "dh-pros-how" },
          h("h3", null, c.lead, c.soon && h("span", { className: "dh-pros-soon" }, "Coming soon")),
          h("ol", null, c.steps.map(([title, text]) => h("li", { key: title }, h("strong", null, title), h("span", null, text)))),
          h("div", { className: "dh-pros-do" }, actions[c.id])),
        h("div", { className: "dh-pros-gets" }, h("h4", null, "What you get"),
          h("ul", null, c.gets.map(([name, text]) => h("li", { key: text }, icon(CLIENT_ICONS[name]), text)))),
        c.id === "developers" && h("a", { className: "dh-pros-page", href: "./project-sample.html" },
          h("img", { src: "./assets/project-sample.webp?v=20261231-pl1", alt: "Open the sample page of Kumbuk: a lit tower at night, above shops, a pool and a garden", width: 1600, height: 862, loading: "lazy" }), h("span", null, "Kumbuk, a sample project. © 2026 Ophiola"))));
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
    const [category, setCategory] = React.useState("all");
    const [homes, setHomes] = React.useState([]);
    React.useEffect(() => { let live = true; loadHomes().then((list) => { if (live) setHomes(list); }); return () => { live = false; }; }, []);
    const types = ["all", ...Object.keys(labels)];
    const available = homes.filter((l) => l.purpose === purpose);
    const cities = [...new Set(homes.map((l) => (l.location || {}).city).filter(Boolean))].sort();
    const budgetProblem = budgetError(minPrice, maxPrice, kind);
    const activePreset = selectedBudgetPreset(minPrice, maxPrice, kind);
    // The listings section below shows every home on the site, so the search narrows that one list.
    const search = (event) => {
      event.preventDefault();
      if (!budgetProblem) searchHomes({ purpose, budgetMode, category, location: locationQuery(location), minPrice, maxPrice, bedrooms });
    };
    const showAll = () => showListings("");
    const resetAll = () => {
      setLocation(""); setMinPrice(""); setMaxPrice(""); setBedrooms("any"); setBudgetMode("total");
      setCategory("all"); showAll();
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
            h("p", { className: "dh-intro" }, "Apartments and homes in Sri Lanka, starting with Colombo.")),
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
                  const supported = key === "all" || available.some((l) => l.category === key);
                  return [key, (key === "all" ? "All types" : labels[key]) + (supported ? "" : " · no listings yet"), !supported];
                })),
                purpose === "buy" && h("div", { className: "dh-budget-mode", role: "group", "aria-label": "Budget type" },
                  [["total", "Total price"], ["monthly", "Monthly payment"]].map(([mode, label]) => button(label, () => { setBudgetMode(mode); setMinPrice(""); setMaxPrice(""); },
                    "dh-chip", { key: mode, "aria-pressed": budgetMode === mode }))),
                h("fieldset", { className: "dh-price-range", "aria-describedby": budgetProblem ? "dh-budget-error" : "dh-budget-summary" },
                  h("legend", null, h("b", null, kind === "monthly" ? "Monthly payment" : kind === "rent" ? "Rent a month" : "Total price"), h("span", null, kind === "buy" ? "Type in millions: 50 means LKR 50 million" : "Type in thousands: 100 means LKR 100,000")),
                  h("div", { className: "dh-price-controls" },
                    h("div", null, h("label", { htmlFor: "dh-min-price" }, "Minimum"),
                      h("input", { id: "dh-min-price", type: "number", min: 0, step: "any", inputMode: "decimal", value: minPrice, placeholder: "Any",
                        "aria-invalid": !!budgetProblem, onChange: e => setMinPrice(e.target.value) })),
                    h("div", null, h("label", { htmlFor: "dh-max-price" }, "Maximum"),
                      h("input", { id: "dh-max-price", type: "number", min: 0, step: "any", inputMode: "decimal", value: maxPrice, placeholder: "Any",
                        "aria-invalid": !!budgetProblem, onChange: e => setMaxPrice(e.target.value) }))),
                  h("output", { id: "dh-budget-summary", className: "dh-budget-rows", "aria-live": "polite", "aria-atomic": true },
                    budgetProblem ? null : budgetRows(minPrice, maxPrice, kind).map(([label, low, high]) => h("span", { key: label }, h("small", null, label), h("b", null, low), h("b", null, h("span", { className: "dh-sr-only" }, "to "), high))))),
                purpose === "rent" && h("p", { className: "dh-search-note" }, "Prices compare per month. Short stays need the owner or agency to confirm dates."),
                h("div", { className: "dh-more-actions" },
                  button("Reset", resetAll, "dh-chip"))))))),
      h(OwnerFeed),
      h(AreaTiles, { inventory: homes, onPick: (city) => searchHomes({ location: city }) }),
      h("section", { className: "dh-section dh-how", id: "dh-journeys", "aria-labelledby": "dh-how-title" },
        h(FeatureCards),
        h("div", { className: "dh-how-foot" },
          h("p", null, h("b", null, "How it works:"), " find a home, see it on video, then visit the one you like."),
          button("Find a home", () => showListings(""), "dh-line"))),
      h(VillaCard),
      h("section", { className: "dh-owners dh-how-owners", "aria-labelledby": "dh-owners-title" },
        h("div", { className: "dh-drift is-tall" }, h("img", { src: "https://images.unsplash.com/photo-1668957065301-bc8cc8691c5f?auto=format&fit=crop&w=1100&q=80", alt: "", loading: "lazy" })),
        h("div", { className: "dh-drift is-small" }, h("img", { src: "./assets/owner-keys.webp", alt: "An agent handing house keys to a home owner beside a small model house", loading: "lazy" })),
        h("div", { className: "dh-owners-text", "data-rise": "" },
          h("h2", { id: "dh-owners-title" }, "List ", h("em", null, "your property")),
          h("p", null, "Own a home or work as an agent?"),
          button("List a property", () => go(store, "list-property"), "dh-line"))),
      h(ClientWays, { store }),
      h(AgentProfileOverlay),
      h(AgencyPage),
      h("section", { className: "dh-vision", "aria-label": "Our vision and mission" },
        h("div", { "data-rise": "" }, h("h2", null, "Our vision"),
          h("p", null, "To become Sri Lanka’s No.\u00a01 property marketplace.")),
        h("div", { "data-rise": "" }, h("h2", null, "Our mission"),
          h("p", null, "To connect people with the right homes through accurate listings, thoughtful guidance and seamless property journeys.")))
    );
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
      h("nav", { "aria-label": "For professionals" }, h("h2", null, "For professionals"),
        button("Join as an agent", () => joinAsAgent(() => go(store, "dashboard")), "dh-footer-link"),
        h("a", { href: "#agency=join", className: "dh-footer-link", onClick: () => { if (store.currentView !== "home") go(store, "home"); } }, "Register your agency"),
        h("a", { href: DEVELOPER_CHAT, target: "_blank", rel: "noopener noreferrer", className: "dh-footer-link" }, "Property developers")),
      h("nav", { "aria-label": "Help" }, h("h2", null, "Help"),
        h("a", { href: "#dh-journeys", className: "dh-footer-link", onClick: (e) => { e.preventDefault(); home(() => scrollToSection("dh-journeys")); } }, "How it works"),
        h("a", { href: "./guides/", className: "dh-footer-link" }, "Renting & buying guides"),
        h("a", { href: "./about.html", className: "dh-footer-link" }, "About DwellHunt"),
        h("a", { href: "./about.html#contact", className: "dh-footer-link" }, "Contact us"),
        h("a", { href: "./privacy.html", className: "dh-footer-link" }, "Privacy Policy")),
      // DwellHunt's own social pages (opened in a new tab).
      h("nav", { className: "dh-footer-social", "aria-label": "DwellHunt on social media" }, h("h2", null, "Social"),
        h("a", { href: "https://www.instagram.com/dwellhunt/", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on Instagram" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: 2 },
            h("rect", { x: 3, y: 3, width: 18, height: 18, rx: 5 }), h("circle", { cx: 12, cy: 12, r: 4 }), h("circle", { cx: 17.5, cy: 6.5, r: 1, fill: "currentColor", stroke: "none" })),
          "Instagram"),
        h("a", { href: "https://www.facebook.com/profile.php?id=61598094395962", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on Facebook" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "currentColor" },
            h("path", { d: "M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8.1v3h2.5V21h2.9z" })),
          "Facebook"),
        h("a", { href: "https://www.youtube.com/@DwellHunt", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on YouTube" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: 2 },
            h("rect", { x: 2, y: 5, width: 20, height: 14, rx: 4 }), h("path", { d: "M10 9l5 3-5 3z", fill: "currentColor", stroke: "none" })),
          "YouTube"),
        h("a", { href: "https://www.tiktok.com/@dwellhunt", target: "_blank", rel: "noopener noreferrer", "aria-label": "DwellHunt on TikTok" },
          h("svg", { viewBox: "0 0 24 24", width: 18, height: 18, "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" },
            h("path", { d: "M13.5 3v12.5a4 4 0 1 1-4-4M13.5 3c.3 3 2.4 5 5.5 5.2" })),
          "TikTok")),
      h("small", { className: "dh-footer-note" }, "DwellHunt checks who is listing a property but does not guarantee title, boundaries or approvals. Before paying any money, have a lawyer check the deed and do a title search.", h("br"), h("br"),
        "© 2026 DwellHunt. All rights reserved.", h("br"), h("a", { href: "./about.html#copyright", style: { textDecoration: "underline" } }, "Copyright and photos"))),
    );
  }
  // Inside the listing form's frame only the homes are shown, with the seller's own one in front (listing-preview.js).
  const FramedHome = () => h("div", { id: "dh-home", className: "dh-home" }, h(OwnerFeed));
  return { Header, Home: buyerPreview() ? FramedHome : Home, Footer };
}
