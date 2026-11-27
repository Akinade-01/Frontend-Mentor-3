// Weather Now: Open-Meteo geocoding + forecast APIs, connected to index.html.
// The design's Berlin sample remains visible on first load. Live data loads
// after a location is selected or searched. No API key is required.

const form = document.querySelector("#search-form");
const input = document.querySelector("#input-container");
const searchButton = document.querySelector("#button-container");
const status = document.querySelector("#status-message");
const suggestionsBox = document.querySelector("#location-suggestions");
const unitsToggle = document.querySelector("#units-toggle");
const unitsMenu = document.querySelector("#units-menu");
const dayToggle = document.querySelector("#day-toggle");
const dayLabel = document.querySelector("#selected-day-label");
const dayMenu = document.querySelector("#day-menu");

const units = { temperature: "celsius", wind: "kmh", precipitation: "mm" };
const iconFile = {
  sunny: "icon-sunny.webp",
  partlyCloudy: "icon-partly-cloudy.webp",
  cloudy: "icon-overcast.webp",
  fog: "icon-fog.webp",
  drizzle: "icon-drizzle.webp",
  rain: "icon-rain.webp",
  snow: "icon-snow.webp",
  storm: "icon-storm.webp",
};

let forecast = null;
let currentPlace = null;
let selectedDate = null;
let suggestions = [];
let activeSuggestion = -1;
let suggestionTimer;
let suggestionController;
let searchController;

function iconFor(code) {
  if (code === 0) return iconFile.sunny;
  if (code <= 2) return iconFile.partlyCloudy;
  if (code === 3) return iconFile.cloudy;
  if (code <= 48) return iconFile.fog;
  if (code <= 57) return iconFile.drizzle;
  if (code <= 67) return iconFile.rain;
  if (code <= 77) return iconFile.snow;
  if (code <= 82) return iconFile.rain;
  if (code <= 86) return iconFile.snow;
  return iconFile.storm;
}

function formatTemperature(celsius) {
  const fahrenheit = units.temperature === "fahrenheit";
  const value = fahrenheit ? celsius * 9 / 5 + 32 : celsius;
  return `${Math.round(value)}°${fahrenheit ? "F" : "C"}`;
}

function formatWind(kmh) {
  const value = units.wind === "mph" ? kmh * 0.621371 : kmh;
  return `${Math.round(value)} ${units.wind === "mph" ? "mph" : "km/h"}`;
}

function formatPrecipitation(mm) {
  const value = units.precipitation === "in" ? mm / 25.4 : mm;
  const amount = units.precipitation === "in" ? value.toFixed(2) : Number(value.toFixed(1));
  return `${amount} ${units.precipitation}`;
}

function renderSampleUnits() {
  if (forecast) return;
  const dailyHighs = [20, 21, 24, 25, 21, 25, 24];
  const dailyLows = [14, 15, 14, 13, 15, 16, 15];
  const hourlyTemps = [20, 20, 20, 19, 18, 18, 17, 17];
  document.querySelector("#current-temperature").textContent = formatTemperature(20);
  const metrics = document.querySelectorAll("#atmosphere-cont .bolden-content");
  metrics[0].textContent = formatTemperature(18);
  metrics[2].textContent = formatWind(14);
  metrics[3].textContent = formatPrecipitation(0);
  document.querySelectorAll(".forecast-card").forEach((card, index) => {
    const temps = card.querySelectorAll(":scope > span");
    temps[1].textContent = formatTemperature(dailyHighs[index]);
    temps[2].textContent = formatTemperature(dailyLows[index]);
  });
  document.querySelectorAll("#hourly-list .hourly-row").forEach((row, index) => {
    row.querySelector(":scope > span").textContent = formatTemperature(hourlyTemps[index]);
  });
}

function localDate(dateString) {
  const [year, month, day] = dateString.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function fullDate(dateString) {
  return localDate(dateString).toLocaleDateString("en", {
    weekday: "long", month: "short", day: "numeric", year: "numeric",
  });
}

function shortDay(dateString) {
  return localDate(dateString).toLocaleDateString("en", { weekday: "short" });
}

function hourText(dateString) {
  const hour = Number(dateString.slice(11, 13));
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

async function findPlaces(query, signal) {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({
    name: query,
    count: "6",
    language: "en",
    format: "json",
  });
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Location search failed. Please try again.");
  const result = await response.json();
  return result.results || [];
}

function placeLabel(place) {
  return [place.name, place.admin1, place.country]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(", ");
}

function closeSuggestions() {
  suggestionsBox.hidden = true;
  input.setAttribute("aria-expanded", "false");
  activeSuggestion = -1;
}

function showSuggestions(places) {
  suggestions = places;
  activeSuggestion = -1;
  suggestionsBox.replaceChildren();

  places.forEach((place, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.setAttribute("role", "option");
    option.textContent = placeLabel(place);
    option.addEventListener("click", () => loadForecast(place));
    suggestionsBox.appendChild(option);
  });

  suggestionsBox.hidden = places.length === 0;
  input.setAttribute("aria-expanded", String(places.length > 0));
}

async function getSuggestions(query) {
  suggestionController?.abort();
  suggestionController = new AbortController();
  try {
    const places = await findPlaces(query, suggestionController.signal);
    if (input.value.trim() === query) showSuggestions(places);
  } catch (error) {
    if (error.name !== "AbortError") closeSuggestions();
  }
}

async function loadForecast(place) {
  closeSuggestions();
  unitsMenu.hidden = true;
  dayMenu.hidden = true;
  unitsToggle.setAttribute("aria-expanded", "false");
  dayToggle.setAttribute("aria-expanded", "false");
  input.value = placeLabel(place);
  status.textContent = "Loading forecast…";
  searchButton.disabled = true;
  searchButton.textContent = "Loading…";

  searchController?.abort();
  searchController = new AbortController();

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
      hourly: "temperature_2m,weather_code",
      daily: "weather_code,temperature_2m_max,temperature_2m_min",
      timezone: "auto",
      forecast_days: "7",
    });
    const response = await fetch(url, { signal: searchController.signal });
    if (!response.ok) throw new Error("Weather request failed. Please try again.");
    forecast = await response.json();
    currentPlace = place;
    selectedDate = forecast.current.time.slice(0, 10);
    renderForecast(place);
    status.textContent = "";
  } catch (error) {
    if (error.name !== "AbortError") {
      status.textContent = error.message || "Could not load weather. Check your connection.";
    }
  } finally {
    searchButton.disabled = false;
    searchButton.textContent = "Search";
  }
}

async function searchLocation(query) {
  status.textContent = "Searching…";
  try {
    const places = await findPlaces(query, new AbortController().signal);
    if (!places.length) {
      status.textContent = "No matching place found. Try adding a country name.";
      return;
    }
    await loadForecast(places[0]);
  } catch (error) {
    status.textContent = error.message || "Location search failed. Check your connection.";
  }
}

function renderForecast(place = currentPlace) {
  const current = forecast.current;
  document.querySelector("#country").textContent = placeLabel(place);
  document.querySelector("#weather-date").textContent = fullDate(current.time);

  const currentIcon = document.querySelector("#weather-icon");
  currentIcon.src = `images/${iconFor(current.weather_code)}`;
  currentIcon.alt = "Current weather";
  document.querySelector("#current-temperature").textContent = formatTemperature(current.temperature_2m);

  const metrics = document.querySelectorAll("#atmosphere-cont .bolden-content");
  metrics[0].textContent = formatTemperature(current.apparent_temperature);
  metrics[1].textContent = `${current.relative_humidity_2m}%`;
  metrics[2].textContent = formatWind(current.wind_speed_10m);
  metrics[3].textContent = formatPrecipitation(current.precipitation);

  const cards = document.querySelectorAll(".forecast-card");
  forecast.daily.time.forEach((date, index) => {
    const card = cards[index];
    const spans = card.querySelectorAll(":scope > span");
    spans[0].textContent = shortDay(date);
    const icon = card.querySelector("img");
    icon.src = `images/${iconFor(forecast.daily.weather_code[index])}`;
    icon.alt = "Weather";
    spans[1].textContent = formatTemperature(forecast.daily.temperature_2m_max[index]);
    spans[2].textContent = formatTemperature(forecast.daily.temperature_2m_min[index]);
  });

  renderDayMenu();
  renderHourly();
}

function renderDayMenu() {
  dayMenu.replaceChildren();
  forecast.daily.time.forEach((date) => {
    const option = document.createElement("button");
    option.type = "button";
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(date === selectedDate));
    option.textContent = fullDate(date);
    option.addEventListener("click", () => {
      selectedDate = date;
      dayLabel.textContent = localDate(date).toLocaleDateString("en", { weekday: "long" });
      dayMenu.hidden = true;
      dayToggle.setAttribute("aria-expanded", "false");
      renderDayMenu();
      renderHourly();
    });
    dayMenu.appendChild(option);
  });
  const selected = localDate(selectedDate).toLocaleDateString("en", { weekday: "long" });
  dayLabel.textContent = selected;
}

function renderHourly() {
  const currentDate = forecast.current.time.slice(0, 10);
  const currentHour = forecast.current.time.slice(0, 13);
  let hours = forecast.hourly.time
    .map((time, index) => ({ time, index }))
    .filter(({ time }) => time.startsWith(selectedDate));

  hours = hours.filter(({ time }) => selectedDate === currentDate
    ? time.slice(0, 13) >= currentHour
    : Number(time.slice(11, 13)) >= 6);
  hours = hours.slice(0, 8);

  const list = document.querySelector("#hourly-list");
  list.replaceChildren();
  hours.forEach(({ time, index }) => {
    const row = document.createElement("div");
    row.className = "hourly-row";
    const icon = document.createElement("img");
    icon.src = `images/${iconFor(forecast.hourly.weather_code[index])}`;
    icon.alt = "";
    const timeLabel = document.createElement("span");
    timeLabel.textContent = hourText(time);
    const details = document.createElement("div");
    details.className = "nature-time";
    details.append(icon, timeLabel);
    const temp = document.createElement("span");
    temp.textContent = formatTemperature(forecast.hourly.temperature_2m[index]);
    row.append(details, temp);
    list.appendChild(row);
  });
}

function refreshUnitSelection() {
  unitsMenu.querySelectorAll("[data-unit]").forEach((button) => {
    button.setAttribute("aria-pressed", String(units[button.dataset.unit] === button.dataset.value));
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = input.value.trim();
  if (!query) {
    status.textContent = "Enter a city or place name.";
    input.focus();
    return;
  }
  const picked = !suggestionsBox.hidden
    ? (suggestions[activeSuggestion] || suggestions[0])
    : null;
  if (picked) loadForecast(picked);
  else searchLocation(query);
});

input.addEventListener("input", () => {
  status.textContent = "";
  clearTimeout(suggestionTimer);
  suggestionController?.abort();
  suggestions = [];
  closeSuggestions();
  const query = input.value.trim();
  if (query.length < 2) {
    return;
  }
  suggestionTimer = setTimeout(() => getSuggestions(query), 250);
});

input.addEventListener("keydown", (event) => {
  if (suggestionsBox.hidden || !suggestions.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    activeSuggestion = (activeSuggestion + direction + suggestions.length) % suggestions.length;
    [...suggestionsBox.children].forEach((option, index) => {
      option.setAttribute("aria-selected", String(index === activeSuggestion));
    });
  } else if (event.key === "Escape") {
    closeSuggestions();
  }
});

unitsToggle.addEventListener("click", () => {
  const opening = unitsMenu.hidden;
  unitsMenu.hidden = !opening;
  unitsToggle.setAttribute("aria-expanded", String(opening));
  dayMenu.hidden = true;
  dayToggle.setAttribute("aria-expanded", "false");
});

unitsMenu.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-unit]");
  if (!button) return;
  units[button.dataset.unit] = button.dataset.value;
  refreshUnitSelection();
  if (forecast) renderForecast();
  else renderSampleUnits();
  unitsMenu.hidden = true;
  unitsToggle.setAttribute("aria-expanded", "false");
});

dayToggle.addEventListener("click", () => {
  if (!forecast) {
    status.textContent = "Search for a place to load its hourly forecast.";
    return;
  }
  const opening = dayMenu.hidden;
  dayMenu.hidden = !opening;
  dayToggle.setAttribute("aria-expanded", String(opening));
  unitsMenu.hidden = true;
  unitsToggle.setAttribute("aria-expanded", "false");
});

document.addEventListener("click", (event) => {
  if (!unitsMenu.contains(event.target) && !unitsToggle.contains(event.target)) {
    unitsMenu.hidden = true;
    unitsToggle.setAttribute("aria-expanded", "false");
  }
  if (!dayMenu.contains(event.target) && !dayToggle.contains(event.target)) {
    dayMenu.hidden = true;
    dayToggle.setAttribute("aria-expanded", "false");
  }
  if (!suggestionsBox.contains(event.target) && event.target !== input) closeSuggestions();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    unitsMenu.hidden = true;
    dayMenu.hidden = true;
    unitsToggle.setAttribute("aria-expanded", "false");
    dayToggle.setAttribute("aria-expanded", "false");
    closeSuggestions();
  }
});

refreshUnitSelection();
