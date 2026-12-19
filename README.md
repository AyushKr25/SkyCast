# SkyCast

[Open SkyCast](https://skycast20.netlify.app/)

SkyCast shows the weather for a city, the next 24 hours and a seven-day outlook. It also includes a map, daylight and moon information, air quality and weather advisories.

## Using SkyCast

Search for a city or use the location button in the search field. On first visit SkyCast opens New Delhi. It remembers the last successful location, temperature units and appearance in this browser. Choosing the location button shares coordinates with the weather, air quality and reverse geocoding providers. Opening Maps loads OpenStreetMap for the selected coordinates.

- **Overview** shows the latest estimate, local model timestamp, daily high and low, wind, humidity, visibility, UV and US AQI. The illustration reflects the current weather and uses stylized terrain.
- **Forecast** shows hourly temperature, humidity, visibility or wind, with the chance of precipitation for the hour ending at each forecast time. Daily details include peak hourly probability, total precipitation and maximum wind.
- **Maps** shows the selected point, local time zone, UTC offset and weather model elevation.
- **Air quality** reports the US and European indices and six pollutant concentrations. [AirNow](https://www.airnow.gov/aqi/aqi-basics/) explains the US categories.
- **Alerts** lists conditions flagged by SkyCast's own thresholds. Consult local weather services for official warnings.
- **Appearance** uses the selected city's daylight by default. Use the moon or sun beside Settings to switch the interface and illustration between Night and Day. Choose **Settings → Appearance → Auto** to follow local daylight again. Hourly weather icons and times always reflect the forecast.

## Data and limitations

[Open-Meteo](https://open-meteo.com/en/docs) supplies model estimates. They can differ from observations at a nearby station. The app checks for updates every ten minutes while visible and on return to the tab. It uses the provider's current reading for “Now” and formats subsequent timestamps in the location's time zone. Daily summaries use the provider's day boundaries. A dash indicates missing data or a measure that doesn't apply.

Air quality comes from the [Copernicus Atmosphere Monitoring Service](https://atmosphere.copernicus.eu/) via [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api). Local readings may differ from regional model estimates. The moon phase is a synodic-month approximation.

Place search uses [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api). [BigDataCloud](https://www.bigdatacloud.com/) provides reverse geocoding and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the map.

## Development

Serve the repository over HTTP. Browser modules require a server, and geolocation requires localhost or HTTPS.

```sh
python -m http.server 5500 --bind 127.0.0.1
```

Open [localhost:5500](http://localhost:5500). No runtime dependencies or API keys are required.

Use a recent Node.js release for the checks and Netlify packaging.

```sh
npm test
npm run build
```

The build copies the public files to `dist/`. Netlify uses the settings in `netlify.toml`. The existing Netlify site uses manual deployments. A GitHub push alone does not publish an update.

## Assets

The landscape is drawn locally on canvas. The [DM Sans license](assets/dm-sans-LICENSE.txt) and [Lucide license](assets/lucide-LICENSE.txt) accompany the bundled font and interface icons.
