"use client";

import { useEffect } from "react";
import { useReducedMotion } from "framer-motion";

import { Canvas } from "@react-three/fiber";
import {
  ContactShadows,
  PerformanceMonitor,
  SceneEnvironment,
  SceneLights,
  SceneFloor,
} from "@react-three/drei";
import { ACESFilmicToneMapping, type Renderer } from "three";

import { isDarkTheme } from "@/components/ui/theme";
import { sceneTier, type SceneCapability } from "@/lib/scene/tier";
import { dataGlass } from "@/lib/scene/materials";
import { recordDowngrade } from "@/lib/scene/quality";

/* ---------------------------------------------------------------------------
   Hero 3D scene — the marketing hero's physical volume.

   Ships on L1 (studio) tier only. Flat and depth tiers render nothing.
   Reduced‑motion preference forces flat tier per the tier contract.
   --------------------------------------------------------------------------- */

export function Hero3DScene({ payload }: { payload: { data: number; label: string } }) {
  const reduced = useReducedMotion();
  const [tier, setTier] = useState<"studio" | "depth" | "flat">("flat");

  useEffect(() => {
    const effective = reduced ? "flat" : tier;
    setTier(effective);
  }, [reduced]);

  const effectiveTier = reduced ? "flat" : tier;

  if (effectiveTier === "flat" || effectiveTier === "depth") return null;

  const dark = isDarkTheme();

  return (
    <div
      className="absolute inset-0 pointer-events-none"
      aria-hidden="true"
    >
      <Canvas
        dpr={Math.min(2, window.devicePixelRatio || 1)}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
        onCreated={(gl) => {
          // ACES filmic tone mapping — one‑time setup, never per‑frame.
          gl.toneMapping = ACESFilmicToneMapping;
          gl.outputColorSpace = "srgb";
          // Register the live renderer so budget specs can assert real gl info.
          const el = gl.domElement as HTMLCanvasElement & { __sceneGl?: unknown };
          el.__sceneGl = gl;
        }}
      >
        <SceneEnvironment
          theme={dark ? "dark" : "light"}
          resolution={1024}
        />
        <PerformanceMonitor
          flipflops={2}
          onDecline={() => {
            setTier((current) => {
              recordDowngrade(current, 0);
              return current === "studio" ? "depth" : "flat";
            });
          }}
          onFallback={() => {
            recordDowngrade(tier, 0);
            setTier("flat");
          }}
        />
        <SceneLights
          intensity={1}
          shadowMapSize={effectiveTier === "studio" ? 2048 : 0}
        />
        <ContactShadows
          position={[0, 0.011, 0]}
          scale={42}
          far={5}
          blur={2.4}
          opacity={dark ? 0.55 : 0.3}
          resolution={512}
          color="#05080c"
        />
        <SceneFloor accent={effectiveTier === "studio"} />
        <ContactShadows
          position={[0, -0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          args={[80, 80]}
          transparent
          opacity={dark ? 0.35 : 0.16}
          color="#05080c"
        />
        <group>
          {/* Data skyline: one bar whose height is the real KPI value */}
          <mesh
            position={[0, 0, 0]}
            material={dataGlass(payload.label, dark ? "dark" : "light", false)}
            castShadow
          >
            <planeGeometry args={[2, 2]} />
          </mesh>
          {/* Ground grid */}
          <Grid
            position={[0, -0.02, 0]}
            args={[10, 10]}
            cellSize={0.9}
            sectionSize={3}
            cellThickness={0.6}
            sectionThickness={1}
            cellColor={dark ? "rgba(255,255,255,0.08)" : "rgba(10,10,10,0.06)"}
            sectionColor={dark ? "rgba(255,255,255,0.15)" : "rgba(10,10,10,0.1)"}
            fadeDistance={48}
            fadeStrength={1.2}
            infiniteGrid={false}
          />
        </group>
      </Canvas>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Hero DOM preview — what lands in first‑load SSR / hydration before the
   WebGL scene resolves. This is the " DOM‑first " contract: the numbers are
   always real text; the 3D is purely decorative and mirrors them.
   --------------------------------------------------------------------------- */

export function HeroDOMPreview({ payload }: { payload: { data: number; label: string } }) {
  const reduced = useReducedMotion();

  return (
    <div
      className="relative mt-12 mx-auto max-w-5xl rounded-2xl border border-line bg-surface/50 p-4 sm:mt-16 sm:max-w-6xl [perspective:1600px]"
      aria-hidden={true}
    >
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 40, rotateX: 8, scale: 0.98 }}
        whileInView={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ type: "spring", difficulty: 6 }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <div className="relative overflow-hidden rounded-xl border border-line bg-background shadow-pop">
          <div className="p-6">
            <h2 className="text-h2 font-semibold mb-2">{payload.label}</h2>
            <p className="text-3xl font-bold text-foreground">
              {payload.data > 0 ? `+${payload.data}` : `${payload.data}`}
            </p>
            <p className="text-sm text-muted opacity-70">
              {payload.data > 0 ? "Above target" : "Below target"}
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}