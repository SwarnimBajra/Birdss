import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Leaf, Loader2, Sparkles, CloudSun, CloudRain, CloudSnow, CloudFog, Wind } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AudioInput } from "@/components/AudioInput";
import { LocationInput, type LocationData } from "@/components/LocationInput";
import { ResultsDisplay } from "@/components/ResultsDisplay";
import { ForestScene3D } from "@/components/ForestScene3D";
import { ForestRangeInfo } from "@/components/ForestRangeInfo";
import { BirdSpeciesGallery } from "@/components/BirdSpeciesGallery";
import { MapPreview } from "@/components/MapPreview";
import { ImageIntelligence } from "@/components/ImageIntelligence";
import { LayerControls, type LayerState } from "@/components/LayerControls";
import { EnvFactors } from "@/components/EnvFactors";
import { AIInsightPanel } from "@/components/AIInsightPanel";
import { WildlifeGallery } from "@/components/WildlifeGallery";
import { EcologicalAnalysisPanel } from "@/components/EcologicalAnalysisPanel";
import { analyzeAudio, type AnalyzeResult, type ImageIntel } from "@/lib/birdApi";
import { fetchForestMetrics, type ForestMetrics } from "@/lib/forestApi";
import { fetchRagChunks } from "@/lib/ragApi";
import { generateEcologicalAnalysis } from "@/lib/ecologicalAnalysis";
import {
  fetchINaturalistData,
  generateSceneBlueprint,
  generateEcosystemInsight,
  type SceneBlueprint,
  type EcosystemInsight
} from "@/lib/scenePlanner";
import { fetchOpenWeather, type WeatherSnapshot } from "@/lib/weather";
import forestHero from "@/assets/forest-hero.jpg";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "MockingBird · Forest Biodiversity Intelligence" },
      { name: "description", content: "AI-powered forest health analysis from bird audio. Detect species, estimate populations, and score ecosystem health." },
    ],
  }),
});

function Index() {
  const [audio, setAudio] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);
  const [location, setLocation] = useState<LocationData>({
    lat: "",
    lon: "",
    climate: "",
    season: "",
    forestName: "",
    biome: "",
    treeDensity: "",
  });
  const [imageIntel, setImageIntel] = useState<ImageIntel | null>(null);
  const [layers, setLayers] = useState<LayerState>({ ndvi: true, fire: true, water: true, landUse: true });
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<string>("");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ecoAnalysis, setEcoAnalysis] = useState<string | null>(null);
  const [ecoLoading, setEcoLoading] = useState(false);
  const [ecoError, setEcoError] = useState<string | null>(null);
  const [ecoMetrics, setEcoMetrics] = useState<ForestMetrics | null>(null);

  // iNaturalist & Gemini Scene Planner integration states
  const [blueprint, setBlueprint] = useState<SceneBlueprint | null>(null);
  const [ecosystemInsight, setEcosystemInsight] = useState<EcosystemInsight | null>(null);
  const [sceneLoading, setSceneLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const ready = audio && location.lat !== "" && location.lon !== "";

  // Trigger iNaturalist and Gemini Scene planning when coordinates change
  useEffect(() => {
    if (location.lat === "" || location.lon === "") {
      setBlueprint(null);
      setEcosystemInsight(null);
      setWeather(null);
      return;
    }

    let active = true;
    async function loadGeospatialInsight() {
      setSceneLoading(true);
      try {
        const latNum = Number(location.lat);
        const lonNum = Number(location.lon);

        // Fetch observations and taxa from iNaturalist
        const inat = await fetchINaturalistData(latNum, lonNum);
        if (!active) return;

        // Generate Geospatial Ecosystem Insight via Gemini
        const insight = await generateEcosystemInsight(latNum, lonNum, {
          climate: location.climate || undefined,
          season: location.season || undefined
        });

        if (!active) return;
        setEcosystemInsight(insight);

        // Update form values automatically based on geospatial data
        let mappedBiome: any = "pine";
        const clim = insight.climate.label.toLowerCase();
        if (clim.includes("alpine") || clim.includes("mountain") || clim.includes("himalayan")) {
          mappedBiome = "alpine";
        } else if (clim.includes("tropical") || clim.includes("rainforest")) {
          mappedBiome = "rainforest";
        } else if (insight.scene_guidance.ground_moisture === "wet") {
          mappedBiome = "wetland";
        } else if (clim.includes("arid") || clim.includes("dry")) {
          mappedBiome = "dry";
        }

        setLocation(prev => ({
          ...prev,
          forestName: insight.location.area_name,
          climate: insight.climate.label,
          season: insight.season.label,
          biome: mappedBiome
        }));

        // Generate 3D Scene Blueprint
        const bp = await generateSceneBlueprint({
          location_text: insight.location.area_name,
          latitude: latNum,
          longitude: lonNum,
          radius_km: 10,
          season: insight.season.label,
          weather_summary: insight.climate.description,
          inaturalist_observations: inat.observations,
          inaturalist_taxa_summary: inat.taxaSummary,
          habitat_tags: inat.habitatTags,
          time_of_day: new Date().getHours() > 18 || new Date().getHours() < 6 ? "Night" : "Day",
          tree_override: location.treeDensity || undefined,
          climate_label: location.climate || undefined,
          biome_hint: (location.biome || undefined) as any,
        });

        if (!active) return;
        setBlueprint(bp);
      } catch (err) {
        console.error("Failed to load ecosystem insights:", err);
      } finally {
        if (active) setSceneLoading(false);
      }
    }

    loadGeospatialInsight();
    return () => {
      active = false;
    };
  }, [location.lat, location.lon]);

  useEffect(() => {
    if (location.lat === "" || location.lon === "") return;
    let active = true;
    const latNum = Number(location.lat);
    const lonNum = Number(location.lon);

    async function loadWeather() {
      setWeatherLoading(true);
      try {
        const data = await fetchOpenWeather(latNum, lonNum);
        if (active) setWeather(data);
      } catch (err) {
        console.error("Failed to load weather:", err);
        if (active) setWeather(null);
      } finally {
        if (active) setWeatherLoading(false);
      }
    }

    loadWeather();
    return () => {
      active = false;
    };
  }, [location.lat, location.lon]);

  useEffect(() => {
    if (!loading) return;
    const phases = [
      "Decoding audio waveform…",
      "Isolating bird vocalizations…",
      "Matching species signatures…",
      "Estimating population density…",
      "Computing biodiversity index…",
    ];
    let p = 0;
    setProgress(0);
    setPhase(phases[0]);
    const id = window.setInterval(() => {
      p = Math.min(95, p + Math.random() * 12 + 4);
      setProgress(p);
      setPhase(phases[Math.min(phases.length - 1, Math.floor((p / 100) * phases.length))]);
    }, 320);
    return () => window.clearInterval(id);
  }, [loading]);

  useEffect(() => {
    if (!result) return;
    const currentResult = result; // capture non-null reference for async closure

    const locationLabel =
      currentResult.forestName || location.forestName || `${location.lat}, ${location.lon}`;

    let active = true;
    async function buildEcologicalAnalysis() {
      setEcoLoading(true);
      setEcoError(null);
      try {
        const speciesNames = currentResult.speciesDetected.map((s) => s.scientificName);
        const [metrics, chunkGroups] = await Promise.all([
          fetchForestMetrics(locationLabel, currentResult),
          Promise.all(
            speciesNames.map((name) =>
              fetchRagChunks(`Ecological knowledge for ${name} in ${locationLabel}.`)
            )
          ),
        ]);

        if (!active) return;
        const resolvedMetrics = metrics ?? {
          unique_species: currentResult.speciesDetected.length,
          shannon_idx: 0,
          dominance: { dominance_score: 0, dominant_species: null },
          native_ratio: 0,
          forest_dependency: 0,
          rarity_score: 0,
          composite_health: { score: 0, label: "Unknown" },
        };

        setEcoMetrics(resolvedMetrics);

        const analysis = await generateEcologicalAnalysis({
          location: locationLabel,
          species: speciesNames,
          metrics: resolvedMetrics,
          retrievedChunks: speciesNames.map((name, index) => ({
            species: name,
            chunks: chunkGroups[index] ?? [],
          })),
        });

        if (!active) return;
        setEcoAnalysis(analysis);
      } catch (err: any) {
        if (!active) return;
        setEcoError(err?.message ?? "Failed to generate ecological analysis");
      } finally {
        if (active) setEcoLoading(false);
      }
    }

    buildEcologicalAnalysis();
    return () => {
      active = false;
    };
  }, [result, location.forestName, location.lat, location.lon]);

  async function run() {
    if (!ready || !audio) return;
    setLoading(true);
    setError(null);
    try {
      const res = await analyzeAudio({
        audio,
        filename: audioName ?? undefined,
        lat: Number(location.lat),
        lon: Number(location.lon),
        climate: location.climate || undefined,
        season: location.season || undefined,
        forestName: location.forestName || undefined,
        biome: (location.biome || undefined) as any,
        imageIntel: imageIntel ?? undefined,
      });
      setProgress(100);
      setResult(res);
      setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 100);
    } catch (e: any) {
      setError(e.message ?? "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${forestHero})` }}
        />
        <div className="absolute inset-0 bg-gradient-canopy" />
        <div className="relative max-w-6xl mx-auto px-6 pt-12 pb-20 text-primary-foreground">
          <div className="flex items-center gap-2 text-sm tracking-widest uppercase opacity-80">
            <Leaf className="h-4 w-4" />
            MockingBird
          </div>
          <h1 className="font-display text-5xl md:text-7xl mt-4 max-w-3xl text-balance">
            Hear the forest. <em className="not-italic text-accent">Read its health.</em>
          </h1>
          <p className="mt-5 max-w-xl text-base md:text-lg opacity-85">
            Record or upload forest audio. Our AI identifies bird species, estimates populations,
            and scores ecosystem health — early warnings, written by birdsong.
          </p>
        </div>
      </section>

      {/* Workflow */}
      <section className="max-w-6xl mx-auto px-6 -mt-12 relative z-10 pb-20">
        <div className="grid lg:grid-cols-2 gap-6">
          <Step number={1} title="Capture audio">
            <AudioInput
              audio={audio}
              onChange={(blob, name) => {
                setAudio(blob);
                setAudioName(name ?? null);
              }}
              onAudioElement={setAudioEl}
            />
          </Step>
          <Step number={2} title="Anchor the location">
            <LocationInput value={location} onChange={setLocation} />
          </Step>
        </div>

        {/* Dynamic 3D preview card once location is set (and analysis hasn't run yet) */}
        {(blueprint || sceneLoading) && !result && (
          <div className="mt-6 space-y-6">
            <div className="rounded-3xl bg-card border border-border p-6 shadow-soft relative overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-display text-2xl font-semibold flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
                    Location Forest Preview
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    3D environmental reconstruction generated from nearby iNaturalist records & Gemini AI
                  </p>
                </div>
                {sceneLoading && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary animate-pulse bg-primary/10 rounded-full px-3 py-1">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Generating 3D blueprint...
                  </div>
                )}
              </div>
              <ForestScene3D
                treeCount={80}
                birdCount={12}
                forestRangeKm2={25}
                healthScore={75}
                biome={location.biome || "pine"}
                audioElement={audioEl}
                audioIntensity={0.15}
                blueprint={blueprint}
                weather={weather}
                seedKey={`${location.lat},${location.lon}`}
              />
              <WeatherBadge weather={weather} loading={weatherLoading} />
            </div>

            {ecosystemInsight && (
              <AIInsightPanel
                result={{} as any}
                intel={{} as any}
                layers={layers}
                ecosystemInsight={ecosystemInsight}
              />
            )}

            <WildlifeGallery lat={location.lat} lon={location.lon} />
          </div>
        )}

        <div className="mt-6">
          <Step number={3} title="Visual intelligence (optional)">
            <ImageIntelligence value={imageIntel} onChange={setImageIntel} />
          </Step>
        </div>

        <div className="mt-8 rounded-3xl bg-card border border-border p-6 shadow-soft flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h3 className="font-display text-2xl">Run analysis</h3>
            <p className="text-sm text-muted-foreground">
              {loading
                ? phase
                : ready
                ? "Audio and coordinates ready — send to the AI engine."
                : "Add an audio sample and location to enable analysis."}
            </p>
            {loading && (
              <div className="mt-3 h-1.5 w-full md:w-80 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-forest-canopy to-amber-bird transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
            {error && <p className="text-sm text-destructive mt-1">{error}</p>}
          </div>
          <Button size="lg" onClick={run} disabled={!ready || loading} className="bg-gradient-forest hover:opacity-90 text-primary-foreground">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span className="ml-2">{loading ? "Analyzing ecosystem…" : "Identify birds"}</span>
          </Button>
        </div>

        {result && (
          <div id="results" className="mt-10 space-y-6">
            <ForestRangeInfo result={result} lat={Number(location.lat)} lon={Number(location.lon)} />
            <MapPreview
              lat={Number(location.lat)}
              lon={Number(location.lon)}
              forestName={result.forestName}
              ecoregion={result.ecoregion}
            />
            <LayerControls value={layers} onChange={setLayers} />
            {result.imageIntel && <EnvFactors intel={result.imageIntel} enabledLayers={layers} />}
            
            {result.imageIntel && (
              <AIInsightPanel
                result={result}
                intel={result.imageIntel}
                layers={layers}
                ecosystemInsight={ecosystemInsight}
              />
            )}

            <WildlifeGallery lat={location.lat} lon={location.lon} />
            
            <div className="relative rounded-3xl bg-card border border-border p-6 shadow-soft">
              <ForestScene3D
                treeCount={Math.round((result.estimatedTreeCount ?? 60000) / 800)}
                birdCount={Math.min(24, Math.max(6, Math.round(result.totalBirds / 2)))}
                forestRangeKm2={result.forestRangeKm2}
                healthScore={result.forestHealthIndex}
                biome={result.biome}
                audioElement={audioEl}
                audioIntensity={0.35}
                blueprint={blueprint}
                weather={weather}
                seedKey={`${location.lat},${location.lon}`}
              />
              <WeatherBadge weather={weather} loading={weatherLoading} />
            </div>
            
            <BirdSpeciesGallery species={result.speciesDetected} />
            <ResultsDisplay result={result} />
            <EcologicalAnalysisPanel
              analysis={ecoAnalysis}
              loading={ecoLoading}
              error={ecoError}
            />
          </div>
        )}
      </section>

      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">
        MockingBird · Forest Biodiversity Intelligence
      </footer>
    </main>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-card border border-border p-6 shadow-soft">
      <div className="flex items-center gap-3 mb-5">
        <div className="h-8 w-8 rounded-full bg-gradient-forest text-primary-foreground flex items-center justify-center font-display text-sm">
          {number}
        </div>
        <h2 className="font-display text-2xl">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function WeatherBadge({ weather, loading }: { weather: WeatherSnapshot | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="absolute top-5 right-5 rounded-2xl bg-card/80 backdrop-blur border border-border px-4 py-2 text-xs text-muted-foreground">
        Loading weather...
      </div>
    );
  }

  if (!weather) return null;

  const main = weather.main.toLowerCase();
  const Icon =
    main.includes("rain") || main.includes("drizzle") || main.includes("thunder")
      ? CloudRain
      : main.includes("snow")
      ? CloudSnow
      : main.includes("fog") || main.includes("mist") || main.includes("haze")
      ? CloudFog
      : CloudSun;

  return (
    <div className="absolute top-5 right-5 rounded-2xl bg-card/85 backdrop-blur border border-border px-4 py-2 shadow-soft text-xs">
      <div className="flex items-center gap-2">
        {weather.iconUrl ? (
          <img src={weather.iconUrl} alt={weather.main} className="h-6 w-6" />
        ) : (
          <Icon className="h-4 w-4 text-foreground" />
        )}
        <div>
          <div className="text-sm font-medium">{Math.round(weather.tempC)} C · {weather.main}</div>
          <div className="text-[11px] text-muted-foreground capitalize">{weather.description}</div>
        </div>
        <div className="ml-2 flex items-center gap-1 text-muted-foreground">
          <Wind className="h-3.5 w-3.5" />
          <span>{Math.round(weather.windMps)} m/s</span>
        </div>
      </div>
    </div>
  );
}
