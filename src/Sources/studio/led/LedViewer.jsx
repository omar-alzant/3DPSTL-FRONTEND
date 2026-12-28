// 3D view for the LED tool: the model, the LED points (click the model to add one), a see-through
// preview of every hole and channel, and an optional cut-away view to look inside.
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { useTheme } from '../../context/ThemeContext';
import { hasWebGL } from '../lib/webgl.js';
import NoWebGL from '../components/NoWebGL.jsx';
import { cutterGeometry } from './cutters.js';

function Fit({ box, fitKey }) {
  const { camera, controls } = useThree();
  useEffect(() => {
    if (!controls || !box) return;
    const s = Math.max(box.size[0], box.size[1], box.size[2], 40);
    const d = s * 2.2;
    controls.target.set(0, 0, box.size[2] / 2);
    camera.position.set(d * 0.35, -d * 0.95, box.size[2] / 2 + d * 0.55);
    camera.near = 0.5;
    camera.far = d * 40;
    camera.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, controls]);
  return null;
}

function Scene({ geometry, color, box, points, selected, onPick, onSelectPoint, adding, specs, section, fitKey, extra }) {
  const light = useTheme().theme === 'light';
  const down = useRef(null);
  const clip = useMemo(() => (section === null || section === undefined ? [] : [new THREE.Plane(new THREE.Vector3(0, -1, 0), section)]), [section]);
  const cutGeoms = useMemo(() => (specs || []).map(cutterGeometry).filter(Boolean), [specs]);
  useEffect(() => () => cutGeoms.forEach((g) => g.dispose()), [cutGeoms]);
  const s = Math.max(box?.size[0] || 0, box?.size[1] || 0, 60);
  const markR = Math.max(1.6, s / 70);

  const onDown = (e) => { down.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }; };
  const onUp = (e) => {
    if (!adding || !down.current) return;
    if (Math.hypot(e.nativeEvent.clientX - down.current.x, e.nativeEvent.clientY - down.current.y) > 5) return;
    e.stopPropagation();
    down.current = null;
    const n = e.face ? e.face.normal.clone().transformDirection(e.object.matrixWorld).normalize() : new THREE.Vector3(0, 0, 1);
    onPick([e.point.x, e.point.y, e.point.z], [n.x, n.y, n.z]);
  };

  return (
    <Canvas camera={{ up: [0, 0, 1], fov: 35, position: [60, -200, 140] }} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, localClippingEnabled: true }}
      onCreated={({ gl }) => { gl.localClippingEnabled = true; }}>
      <color attach="background" args={[light ? '#ece9fd' : '#11113f']} />
      <hemisphereLight args={['#ffffff', '#8a84c8', 1.4]} />
      <directionalLight position={[60, -80, 140]} intensity={2.1} />
      <directionalLight position={[-90, 60, 60]} intensity={0.8} />
      <directionalLight position={[0, 120, -40]} intensity={0.4} />
      {geometry && (
        <mesh geometry={geometry} onPointerDown={onDown} onPointerUp={onUp}>
          <meshStandardMaterial color={color} roughness={0.55} metalness={0.05} clippingPlanes={clip} side={THREE.DoubleSide}
            transparent={!!(specs && specs.length)} opacity={specs && specs.length ? 0.55 : 1} />
        </mesh>
      )}
      {extra && extra.map((g, i) => (
        <mesh key={i} geometry={g}><meshStandardMaterial color={color} roughness={0.55} clippingPlanes={clip} side={THREE.DoubleSide} /></mesh>
      ))}
      {cutGeoms.map((g, i) => (
        <mesh key={i} geometry={g} renderOrder={5}>
          <meshBasicMaterial color="#ff2d55" transparent opacity={0.5} depthWrite={false} depthTest={false} />
        </mesh>
      ))}
      {points.map((p, i) => (
        <mesh key={i} position={p.p} renderOrder={6} onClick={(e) => { e.stopPropagation(); onSelectPoint(i); }}>
          <sphereGeometry args={[markR * (i === selected ? 1.35 : 1), 18, 12]} />
          <meshBasicMaterial color={i === selected ? '#6a4dff' : '#ffd43b'} depthTest={false} transparent />
        </mesh>
      ))}
      <Grid rotation={[Math.PI / 2, 0, 0]} args={[s * 3, s * 3]} cellSize={10} sectionSize={50}
        cellColor={light ? '#d3cdf6' : '#232368'} sectionColor={light ? '#a99cf5' : '#3b2f9a'} fadeDistance={s * 8} />
      <OrbitControls makeDefault enableDamping />
      <Fit box={box} fitKey={fitKey} />
    </Canvas>
  );
}

export default function LedViewer(props) {
  return hasWebGL() ? <div style={{ position: 'absolute', inset: 0, cursor: props.adding ? 'crosshair' : 'auto' }}><Scene {...props} /></div> : <NoWebGL />;
}
