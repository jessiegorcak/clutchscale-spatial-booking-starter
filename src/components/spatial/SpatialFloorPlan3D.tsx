"use client";

import { useRef, useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, ContactShadows, Environment, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { SpatialZone } from "./spatialData";

interface FloorPlan3DProps {
  zones: SpatialZone[];
  hoveredZoneId: string | null;
  selectedZone: SpatialZone | null;
  onHoverZone: (id: string | null) => void;
  onSelectZone: (zone: SpatialZone) => void;
  reducedMotion: boolean;
}

const OVERVIEW_POS = new THREE.Vector3(0, 12.6, 10.2);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.2, 0.2);

function CameraRig({ selectedZone, reducedMotion }: { selectedZone: SpatialZone | null; reducedMotion: boolean }) {
  const { camera } = useThree();
  const targetRef = useRef(OVERVIEW_TARGET.clone());
  const desiredPos = useMemo(
    () => (selectedZone ? new THREE.Vector3(...selectedZone.cameraEye) : OVERVIEW_POS.clone()),
    [selectedZone]
  );
  const desiredTarget = useMemo(
    () => (selectedZone ? new THREE.Vector3(...selectedZone.cameraTarget) : OVERVIEW_TARGET.clone()),
    [selectedZone]
  );

  useFrame((_, delta) => {
    const t = reducedMotion ? 1 : 1 - Math.exp(-delta * 4.5);
    camera.position.lerp(desiredPos, t);
    targetRef.current.lerp(desiredTarget, t);
    camera.lookAt(targetRef.current);
  });

  return null;
}

function ZoneBlock({
  zone,
  hovered,
  selected,
  anySelected,
  onHover,
  onSelect,
}: {
  zone: SpatialZone;
  hovered: boolean;
  selected: boolean;
  anySelected: boolean;
  onHover: (v: boolean) => void;
  onSelect: () => void;
}) {
  const meshRef = useRef<THREE.Group>(null);
  const [w, h, d] = zone.size;

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const targetY = zone.position[1] + (hovered && !anySelected ? 0.22 : 0);
    meshRef.current.position.y += (targetY - meshRef.current.position.y) * Math.min(1, delta * 10);
  });

  // Interior architectural tables / lounge pods visible when zoomed in at eye level
  const furniturePositions: Array<[number, number]> = [
    [-w * 0.26, -d * 0.2],
    [w * 0.26, -d * 0.2],
    [-w * 0.22, d * 0.22],
    [w * 0.22, d * 0.22],
  ];

  return (
    <group
      ref={meshRef}
      position={[zone.position[0], zone.position[1], zone.position[2]]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(false);
        document.body.style.cursor = "auto";
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Zone floor platform */}
      <RoundedBox args={[w, 0.16, d]} radius={0.08} smoothness={3} position={[0, -h * 0.5 + 0.08, 0]} receiveShadow castShadow>
        <meshStandardMaterial
          color={selected || hovered ? "#1c222d" : "#11161f"}
          roughness={0.35}
          metalness={0.55}
          emissive={zone.accent}
          emissiveIntensity={selected ? 0.24 : hovered ? 0.16 : 0.04}
        />
      </RoundedBox>

      {/* Glowing perimeter glass/accent rim */}
      <mesh position={[0, -h * 0.5 + 0.18, 0]}>
        <boxGeometry args={[w + 0.04, 0.04, d + 0.04]} />
        <meshStandardMaterial
          color={zone.accent}
          emissive={zone.accent}
          emissiveIntensity={selected || hovered ? 1.4 : 0.45}
          roughness={0.2}
        />
      </mesh>

      {/* Translucent architectural glass walls */}
      <mesh position={[0, 0.05, -d / 2 + 0.04]}>
        <boxGeometry args={[w - 0.1, h * 0.85, 0.06]} />
        <meshPhysicalMaterial
          color="#0f172a"
          roughness={0.12}
          metalness={0.2}
          transmission={0.55}
          transparent
          opacity={selected ? 0.42 : 0.52}
        />
      </mesh>

      {/* Sculptural interior tables & warm ambient lamps */}
      {furniturePositions.map(([fx, fz], idx) => (
        <group key={idx} position={[fx, -h * 0.5 + 0.34, fz]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.26, 0.22, 0.34, 20]} />
            <meshStandardMaterial color="#1f2937" roughness={0.3} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.24, 0]}>
            <sphereGeometry args={[0.07, 12, 12]} />
            <meshStandardMaterial color={zone.accent} emissive={zone.accent} emissiveIntensity={selected ? 2.2 : 1.1} />
          </mesh>
        </group>
      ))}

      {/* Floating zone HUD badge in overview mode */}
      {!anySelected && (
        <Html position={[0, h * 0.55 + 0.35, 0]} center distanceFactor={14} style={{ pointerEvents: "none" }}>
          <div
            style={{
              background: hovered ? "rgba(9,11,15,0.94)" : "rgba(9,11,15,0.78)",
              border: `1px solid ${hovered ? zone.accent : "rgba(255,255,255,0.14)"}`,
              borderRadius: 12,
              padding: "6px 11px",
              whiteSpace: "nowrap",
              backdropFilter: "blur(10px)",
              boxShadow: hovered ? `0 0 24px ${zone.accent}44` : "0 8px 24px rgba(0,0,0,0.45)",
              transition: "all 0.2s ease",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: 99, background: zone.accent, display: "inline-block" }} />
              <span style={{ color: "#f8fafc", fontWeight: 700, fontSize: 12 }}>{zone.name}</span>
            </div>
            <div style={{ color: "#94a3b8", fontSize: 10, marginTop: 2 }}>
              {zone.capacityMin}–{zone.capacityMax} guests · {zone.minSpendLabel}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

export function SpatialFloorPlan3D({
  zones,
  hoveredZoneId,
  selectedZone,
  onHoverZone,
  onSelectZone,
  reducedMotion,
}: FloorPlan3DProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [0, 12.6, 10.2], fov: 42, near: 0.1, far: 80 }}
      style={{ width: "100%", height: "100%", background: "#06080c" }}
    >
      <color attach="background" args={["#06080c"]} />
      <fog attach="fog" args={["#06080c", 16, 38]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[8, 14, 6]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
      <pointLight position={[-6, 5, -4]} intensity={1.1} color="#f59e0b" />
      <pointLight position={[6, 5, 4]} intensity={0.9} color="#14f1c9" />
      <Environment preset="night" />

      {/* Architectural Rooftop Deck Slab */}
      <mesh position={[0, -0.12, 0]} receiveShadow>
        <boxGeometry args={[14.8, 0.24, 10.4]} />
        <meshStandardMaterial color="#0b0f16" roughness={0.65} metalness={0.35} />
      </mesh>
      <gridHelper args={[16, 16, "#1e293b", "#111827"]} position={[0, 0.01, 0]} />

      {/* Skyline perimeter railing */}
      <mesh position={[0, 0.35, -5.15]}>
        <boxGeometry args={[14.8, 0.7, 0.08]} />
        <meshPhysicalMaterial color="#1e293b" roughness={0.15} transmission={0.65} transparent opacity={0.45} />
      </mesh>

      {zones
        .filter((z) => z.active)
        .map((zone) => (
          <ZoneBlock
            key={zone.id}
            zone={zone}
            hovered={hoveredZoneId === zone.id}
            selected={selectedZone?.id === zone.id}
            anySelected={Boolean(selectedZone)}
            onHover={(v) => onHoverZone(v ? zone.id : null)}
            onSelect={() => onSelectZone(zone)}
          />
        ))}

      <ContactShadows position={[0, 0.02, 0]} opacity={0.5} scale={18} blur={2.4} far={4} />
      <CameraRig selectedZone={selectedZone} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
