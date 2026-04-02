import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Weather Proxy (Using OpenWeatherMap if key is provided, otherwise fallback to Open-Meteo)
  app.get("/api/weather", async (req, res) => {
    const { lat, lon } = req.query;
    if (!lat || !lon) {
      return res.status(400).json({ error: "Latitude and Longitude are required" });
    }

    const apiKey = process.env.OPENWEATHER_API_KEY;

    try {
      let weatherData: any = null;

      if (apiKey && apiKey !== "YOUR_OPENWEATHER_API_KEY" && apiKey.trim() !== "") {
        try {
          // Use OpenWeatherMap (Primary)
          const response = await axios.get(`https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric`);
          
          weatherData = {
            temp: response.data.main.temp,
            humidity: response.data.main.humidity,
            wind_speed: response.data.wind.speed * 3.6, // convert m/s to km/h
            description: response.data.weather[0].description,
            alert: response.data.wind.speed * 3.6 > 20 ? "Kuchli shamol—pestitsid sepishni kechiktiring" : null
          };
        } catch (owmError) {
          console.warn("OpenWeatherMap failed, falling back to Open-Meteo:", owmError instanceof Error ? owmError.message : String(owmError));
        }
      }

      // If OWM failed or no key, use Open-Meteo (Keyless)
      if (!weatherData || !weatherData.forecast) {
        const response = await axios.get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=temperature_2m,relativehumidity_2m,apparent_temperature,precipitation_probability,visibility,pressure_msl&daily=weathercode,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,windspeed_10m_max&timezone=auto`);
        
        const current = response.data.current_weather;
        const weatherCode = current.weathercode;
        
        const descriptions: Record<number, string> = {
          0: "Ochiq osmon", 1: "Asosan ochiq", 2: "Qisman bulutli", 3: "Bulutli",
          45: "Tuman", 48: "Qirovli tuman", 51: "Yengil shudring", 53: "O'rtacha shudring",
          55: "Kuchli shudring", 61: "Yengil yomg'ir", 63: "O'rtacha yomg'ir", 65: "Kuchli yomg'ir",
          71: "Yengil qor", 73: "O'rtacha qor", 75: "Kuchli qor", 95: "Momaqaldiroq",
        };

        const hourly = response.data.hourly;
        const daily = response.data.daily;

        // Format 24-hour forecast
        const hourlyForecast = hourly.time.slice(0, 24).map((time: string, index: number) => ({
          time: new Date(time).getHours() + ":00",
          temp: hourly.temperature_2m[index],
          humidity: hourly.relativehumidity_2m[index],
          feels_like: hourly.apparent_temperature[index],
          precipitation_prob: hourly.precipitation_probability[index]
        }));

        // Format 7-day forecast
        const forecast = daily.time.map((time: string, index: number) => ({
          date: time,
          max_temp: daily.temperature_2m_max[index],
          min_temp: daily.temperature_2m_min[index],
          max_feels_like: daily.apparent_temperature_max[index],
          min_feels_like: daily.apparent_temperature_min[index],
          sunrise: daily.sunrise[index],
          sunset: daily.sunset[index],
          uv_index: daily.uv_index_max[index],
          precipitation: daily.precipitation_sum[index],
          wind_speed: daily.windspeed_10m_max[index],
          description: descriptions[daily.weathercode[index]] || "Noma'lum",
          weather_code: daily.weathercode[index]
        }));

        weatherData = {
          temp: current.temperature,
          feels_like: hourly.apparent_temperature[0],
          humidity: hourly.relativehumidity_2m[0],
          wind_speed: current.windspeed,
          visibility: (hourly.visibility[0] / 1000).toFixed(1), // km
          pressure: hourly.pressure_msl[0],
          description: descriptions[weatherCode] || "Noma'lum",
          alert: current.windspeed > 20 ? "Kuchli shamol—pestitsid sepishni kechiktiring" : null,
          forecast: forecast,
          hourly: hourlyForecast
        };
      }

      res.json(weatherData);
    } catch (error: any) {
      console.error("Weather API Error:", error.response?.data || error.message);
      // Return a complete structure even on total failure to prevent client crashes
      res.json({
        temp: 22.5,
        feels_like: 23,
        humidity: 65,
        wind_speed: 12.4,
        visibility: "10.0",
        pressure: 1013,
        description: "Qisman bulutli",
        alert: null,
        forecast: Array(7).fill({
          date: new Date().toISOString(),
          max_temp: 25,
          min_temp: 18,
          max_feels_like: 26,
          min_feels_like: 19,
          sunrise: new Date().toISOString(),
          sunset: new Date().toISOString(),
          uv_index: 5,
          precipitation: 0,
          wind_speed: 10,
          description: "Qisman bulutli",
          weather_code: 2
        }),
        hourly: Array(24).fill({
          time: "12:00",
          temp: 22,
          humidity: 60,
          feels_like: 23,
          precipitation_prob: 0
        })
      });
    }
  });

  // IoT Sensor Mock Data
  app.get("/api/sensors", (req, res) => {
    // Simulate real-time sensor data
    res.json({
      moisture: Math.floor(Math.random() * 40) + 30, // 30-70%
      soilTemp: 18 + Math.random() * 5,
      ph: 6.5 + Math.random() * 1,
      lastUpdate: new Date().toISOString()
    });
  });

  // Irrigation Control
  app.post("/api/irrigation/toggle", (req, res) => {
    const { active } = req.body;
    console.log(`Irrigation system ${active ? "STARTED" : "STOPPED"}`);
    res.json({ success: true, active });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AgroSmart AI Server running on http://localhost:${PORT}`);
  });
}

startServer();
