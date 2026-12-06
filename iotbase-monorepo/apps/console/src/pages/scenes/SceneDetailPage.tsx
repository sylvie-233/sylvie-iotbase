import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Activity,
  AirVent,
  ArrowLeft,
  BellRing,
  Building2,
  Copy,
  Cpu,
  Download,
  Fan,
  ImagePlus,
  Lightbulb,
  MapPin,
  Move,
  Plus,
  Save,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  DeviceItem,
  DeviceStatus,
  LatestTelemetryItem,
  Paginated,
  SceneAlarmItem,
  SceneDetail,
  SceneDrawing,
  SceneInput,
  SceneLayoutDevice,
  SceneRoom,
  SceneTelemetryItem,
  SceneWall,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { compressImage, exportScenePng } from '@/lib/image';
import { SceneShareModal } from './SceneShareModal';
import { clsx } from 'clsx';

const statusMeta: Record<
  DeviceStatus,
  { label: string; dot: string; ring: string; badge: 'teal' | 'amber' | 'coral' | 'slate' }
> = {
  online: { label: '在线', dot: 'bg-teal-500', ring: 'border-teal-500', badge: 'teal' },
  offline: { label: '离线', dot: 'bg-slate-400', ring: 'border-slate-400', badge: 'slate' },
  inactive: { label: '未激活', dot: 'bg-amber-500', ring: 'border-amber-500', badge: 'amber' },
  disabled: { label: '已停用', dot: 'bg-coral-500', ring: 'border-coral-500', badge: 'coral' },
};

const alarmMeta: Record<
  SceneAlarmItem['level'],
  { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate'; dot: string }
> = {
  critical: { label: '紧急', tone: 'coral', dot: 'bg-coral-500' },
  major: { label: '重要', tone: 'amber', dot: 'bg-amber-500' },
  minor: { label: '一般', tone: 'blue', dot: 'bg-ink-700' },
  info: { label: '提示', tone: 'slate', dot: 'bg-slate-400' },
};

function formatTelemetryValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  }
  if (typeof value === 'boolean') return value ? '开' : '关';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function deviceIcon(deviceName: string, productName: string) {
  const text = `${deviceName} ${productName}`;
  if (/灯|light|bulb/i.test(text)) return Lightbulb;
  if (/风扇|fan/i.test(text)) return Fan;
  if (/空调|air|hvac/i.test(text)) return AirVent;
  if (/传感|sensor|温|湿|仪/i.test(text)) return Activity;
  return Cpu;
}

export function SceneDetailPage() {
  const { id } = useParams<{ id: string }>();
  const scenePk = Number(id);
  const navigate = useNavigate();
  const canManage = usePermission()('scene:manage');
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drawingClipboardRef = useRef<
    { kind: 'room'; room: SceneRoom } | { kind: 'wall'; wall: SceneWall } | null
  >(null);

  const {
    data: scene,
    isLoading,
    error,
    mutate,
  } = useSWR<SceneDetail>(Number.isFinite(scenePk) ? `/scenes/${scenePk}` : null, fetcher, {
    refreshInterval: 10_000,
    revalidateOnFocus: false,
  });
  const { data: devicesData } = useSWR<Paginated<DeviceItem>>(
    '/devices?page=1&pageSize=200',
    fetcher,
    { refreshInterval: 60_000 },
  );

  const [showTelemetry, setShowTelemetry] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const seenAlarms = useRef<Set<number> | null>(null);
  const { data: sceneTelemetry } = useSWR<SceneTelemetryItem[]>(
    Number.isFinite(scenePk) && showTelemetry ? `/scenes/${scenePk}/telemetry` : null,
    fetcher,
    { refreshInterval: 10_000 },
  );
  const { data: sceneAlarms } = useSWR<SceneAlarmItem[]>(
    Number.isFinite(scenePk) ? `/scenes/${scenePk}/alarms` : null,
    fetcher,
    { refreshInterval: 10_000 },
  );

  function playBeep(): void {
    try {
      const context = audioRef.current ?? new AudioContext();
      audioRef.current = context;
      void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.1, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.35);
    } catch {
      // 浏览器未允许音频时静默
    }
  }

  useEffect(() => {
    if (!sceneAlarms) return;
    const current = new Set(sceneAlarms.map((alarm) => alarm.id));
    if (!seenAlarms.current) {
      seenAlarms.current = current;
      return;
    }
    if (soundEnabled && [...current].some((id) => !seenAlarms.current!.has(id))) {
      playBeep();
    }
    seenAlarms.current = current;
  }, [sceneAlarms, soundEnabled]);

  const [mode, setMode] = useState<'edit' | 'view'>(canManage ? 'edit' : 'view');
  const [layout, setLayout] = useState<SceneLayoutDevice[]>([]);
  const [selectedPk, setSelectedPk] = useState<number | null>(null);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [bgDirty, setBgDirty] = useState(false);
  const [metaDirty, setMetaDirty] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [groupName, setGroupName] = useState('');
  const [floorNo, setFloorNo] = useState(1);
  const [background, setBackground] = useState<{
    dataUrl: string | null;
    thumb: string | null;
    fileName: string | null;
    width: number;
    height: number;
  }>({ dataUrl: null, thumb: null, fileName: null, width: 1600, height: 1000 });
  const [drawing, setDrawing] = useState<SceneDrawing>({ walls: [], rooms: [] });
  const [drawingDirty, setDrawingDirty] = useState(false);
  const [tool, setTool] = useState<'select' | 'wall' | 'room'>('select');
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawPreview, setDrawPreview] = useState<{ x: number; y: number } | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [addFloorOpen, setAddFloorOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [newFloorName, setNewFloorName] = useState('');
  const [newFloorGroup, setNewFloorGroup] = useState('');
  const [newFloorNo, setNewFloorNo] = useState('2');
  const [creatingFloor, setCreatingFloor] = useState(false);
  const dirty = layoutDirty || bgDirty || drawingDirty || metaDirty;

  // 离开页面前提示未保存的绘制/布局修改，避免误操作丢失
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // 站内 Link（侧栏、返回、设备详情等）不会触发 beforeunload，这里统一拦截
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const href = anchor.getAttribute('href') ?? '';
      if (!href || href.startsWith('http') || href.startsWith('#')) return;
      if (window.confirm('当前场景有未保存修改，确定离开？')) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('click', handler, true);
    return () => document.removeEventListener('click', handler, true);
  }, [dirty]);

  // 切换楼层复用同一个组件实例，清空上一层的设备 / 绘制选中状态
  useEffect(() => {
    setSelectedPk(null);
    setSelectedDrawingId(null);
  }, [scenePk]);

  const { data: latest } = useSWR<{ items: LatestTelemetryItem[]; updatedAt: string | null }>(
    selectedPk ? `/devices/${selectedPk}/telemetry/latest` : null,
    fetcher,
    { refreshInterval: 15_000 },
  );

  // 场景基础信息
  useEffect(() => {
    if (!scene) return;
    setName(scene.name);
    setDescription(scene.description ?? '');
    setGroupName(scene.groupName ?? '');
    setFloorNo(scene.floorNo ?? 1);
    setBackground({
      dataUrl: scene.backgroundData,
      thumb: scene.thumbnailData,
      fileName: scene.backgroundName,
      width: scene.width,
      height: scene.height,
    });
    setBgDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scene?.id,
    scene?.backgroundData,
    scene?.thumbnailData,
    scene?.backgroundName,
    scene?.groupName,
    scene?.floorNo,
  ]);

  // 绘制数据同步：有未保存修改时不覆盖
  useEffect(() => {
    if (!scene || drawingDirty) return;
    // 兼容 API 返回值可能是字符串或缺少数组字段的情况，保证 rooms/walls 始终可用
    let source: unknown = scene.drawing;
    for (let attempt = 0; attempt < 2 && typeof source === 'string'; attempt += 1) {
      try {
        source = JSON.parse(source);
      } catch {
        source = null;
      }
    }
    const candidate = source && typeof source === 'object' ? (source as Partial<SceneDrawing>) : {};
    setDrawing({
      walls: Array.isArray(candidate.walls) ? candidate.walls : [],
      rooms: Array.isArray(candidate.rooms) ? candidate.rooms : [],
    });
  }, [scene, drawingDirty]);

  // 布局同步：有未保存修改时不覆盖
  useEffect(() => {
    if (!scene || layoutDirty) return;
    setLayout(
      scene.devices.map((device) => ({
        devicePk: device.devicePk,
        x: device.x,
        y: device.y,
        label: device.label,
        icon: device.icon,
      })),
    );
  }, [scene, layoutDirty]);

  const deviceMap = useMemo(
    () => new Map((devicesData?.list ?? []).map((device) => [device.id, device])),
    [devicesData],
  );
  const sceneDeviceMap = useMemo(
    () => new Map((scene?.devices ?? []).map((device) => [device.devicePk, device])),
    [scene],
  );
  const telemetryMap = useMemo(
    () => new Map((sceneTelemetry ?? []).map((item) => [item.devicePk, item])),
    [sceneTelemetry],
  );
  const alarmMap = useMemo(() => {
    const map = new Map<number, SceneAlarmItem[]>();
    for (const alarm of sceneAlarms ?? []) {
      const list = map.get(alarm.devicePk) ?? [];
      list.push(alarm);
      map.set(alarm.devicePk, list);
    }
    return map;
  }, [sceneAlarms]);

  function metaFor(devicePk: number) {
    const sceneDevice = sceneDeviceMap.get(devicePk);
    const device = deviceMap.get(devicePk);
    return {
      deviceName: sceneDevice?.deviceName ?? device?.deviceName ?? `设备 #${devicePk}`,
      productName: sceneDevice?.productName ?? device?.productName ?? '',
      productKey: sceneDevice?.productKey ?? device?.productKey ?? '',
      status: (sceneDevice?.status ?? device?.status ?? 'offline') as DeviceStatus,
      lastSeenAt: sceneDevice?.lastSeenAt ?? device?.lastSeenAt ?? null,
      deviceId: sceneDevice?.deviceId ?? device?.deviceId ?? '',
    };
  }

  const selectedMeta = selectedPk ? metaFor(selectedPk) : null;
  const selectedAlarms = selectedPk ? (alarmMap.get(selectedPk) ?? []) : [];
  const selectedLayout = layout.find((item) => item.devicePk === selectedPk) ?? null;
  const selectedRoom = drawing.rooms.find((room) => room.id === selectedDrawingId);
  const selectedWall = drawing.walls.find((wall) => wall.id === selectedDrawingId);

  function duplicateDrawingItem(
    source: { kind: 'room'; room: SceneRoom } | { kind: 'wall'; wall: SceneWall },
  ): void {
    const id = `${source.kind}-${Date.now().toString(36)}`;
    if (source.kind === 'room') {
      const room = source.room;
      const next: SceneRoom = {
        ...room,
        id,
        x: clampPercent(Math.min(100 - room.width, room.x + 3)),
        y: clampPercent(Math.min(100 - room.height, room.y + 3)),
        label: room.label ? `${room.label} 副本` : '副本房间',
      };
      setDrawing((current) => ({ ...current, rooms: [...current.rooms, next] }));
    } else {
      const wall = source.wall;
      const next: SceneWall = {
        ...wall,
        id,
        x1: clampPercent(wall.x1 + 3),
        y1: clampPercent(wall.y1 + 3),
        x2: clampPercent(wall.x2 + 3),
        y2: clampPercent(wall.y2 + 3),
      };
      setDrawing((current) => ({ ...current, walls: [...current.walls, next] }));
    }
    setSelectedDrawingId(id);
    setSelectedPk(null);
    setDrawingDirty(true);
  }

  function copySelectedDrawing(): void {
    if (selectedRoom) {
      drawingClipboardRef.current = { kind: 'room', room: { ...selectedRoom } };
      toast('已复制房间，Ctrl / ⌘ + V 粘贴副本');
    } else if (selectedWall) {
      drawingClipboardRef.current = { kind: 'wall', wall: { ...selectedWall } };
      toast('已复制墙体，Ctrl / ⌘ + V 粘贴副本');
    }
  }

  useEffect(() => {
    if (mode !== 'edit') return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === 'Escape') {
        setSelectedDrawingId(null);
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'c' && selectedDrawingId) {
        copySelectedDrawing();
      } else if (key === 'v' && drawingClipboardRef.current) {
        event.preventDefault();
        duplicateDrawingItem(drawingClipboardRef.current);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedDrawingId, selectedRoom, selectedWall]);

  function applyLayoutPreset(
    kind: 'grid' | 'horizontal' | 'vertical' | 'center-x' | 'center-y',
  ): void {
    if (layout.length === 0) return;
    setLayout((current) => {
      const next = current.map((item) => ({ ...item }));
      if (kind === 'grid') {
        for (const item of next) {
          item.x = clampPercent(Math.round(item.x / 5) * 5);
          item.y = clampPercent(Math.round(item.y / 5) * 5);
        }
      } else if (kind === 'horizontal') {
        const sorted = [...next].sort((a, b) => a.x - b.x);
        sorted.forEach((item, index) => {
          item.x = sorted.length === 1 ? 50 : 5 + (90 * index) / (sorted.length - 1);
        });
      } else if (kind === 'vertical') {
        const sorted = [...next].sort((a, b) => a.y - b.y);
        sorted.forEach((item, index) => {
          item.y = sorted.length === 1 ? 50 : 5 + (90 * index) / (sorted.length - 1);
        });
      } else if (kind === 'center-x') {
        for (const item of next) item.x = 50;
      } else {
        for (const item of next) item.y = 50;
      }
      return next;
    });
    setLayoutDirty(true);
    toast('布局已调整，记得保存场景');
  }

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { online: 0, offline: 0, inactive: 0, disabled: 0 };
    for (const item of layout) {
      const status = metaFor(item.devicePk).status;
      counts[status] = (counts[status] ?? 0) + 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, scene, devicesData]);

  const filteredDevices = (devicesData?.list ?? []).filter((device) => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return true;
    return (
      device.deviceName.toLowerCase().includes(keyword) ||
      device.deviceId.toLowerCase().includes(keyword) ||
      device.productName.toLowerCase().includes(keyword)
    );
  });

  function addDevice(device: DeviceItem, x = 50, y = 50): void {
    if (layout.some((item) => item.devicePk === device.id)) {
      toast('设备已在场景中', 'info');
      setSelectedPk(device.id);
      return;
    }
    setLayout((current) => [...current, { devicePk: device.id, x, y, label: null, icon: null }]);
    setLayoutDirty(true);
    setSelectedPk(device.id);
  }

  function removeSelected(): void {
    if (!selectedPk) return;
    setLayout((current) => current.filter((item) => item.devicePk !== selectedPk));
    setLayoutDirty(true);
    setSelectedPk(null);
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, device: DeviceItem): void {
    event.dataTransfer.setData('text/device-pk', String(device.id));
    event.dataTransfer.effectAllowed = 'copy';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    if (mode !== 'edit') return;
    const pk = Number(event.dataTransfer.getData('text/device-pk'));
    const canvas = canvasRef.current;
    if (!pk || !canvas) return;
    const device = deviceMap.get(pk);
    if (!device) return;
    const rect = canvas.getBoundingClientRect();
    const x = clampPercent(((event.clientX - rect.left) / rect.width) * 100);
    const y = clampPercent(((event.clientY - rect.top) / rect.height) * 100);
    if (layout.some((item) => item.devicePk === pk)) {
      setLayout((current) =>
        current.map((item) => (item.devicePk === pk ? { ...item, x, y } : item)),
      );
      setLayoutDirty(true);
      setSelectedPk(pk);
    } else {
      addDevice(device, x, y);
    }
  }

  function startMarkerDrag(event: ReactPointerEvent<HTMLButtonElement>, devicePk: number): void {
    if (mode !== 'edit' || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedPk(devicePk);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const move = (moveEvent: PointerEvent) => {
      const x = clampPercent(snapValue(((moveEvent.clientX - rect.left) / rect.width) * 100));
      const y = clampPercent(snapValue(((moveEvent.clientY - rect.top) / rect.height) * 100));
      setLayout((current) =>
        current.map((item) => (item.devicePk === devicePk ? { ...item, x, y } : item)),
      );
      setLayoutDirty(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function snapValue(value: number): number {
    return Math.round(value);
  }

  function snapPoint(
    point: { x: number; y: number },
    excludeWallId?: string,
  ): { x: number; y: number } {
    const target = { x: snapValue(point.x), y: snapValue(point.y) };
    for (const wall of drawing.walls) {
      if (wall.id === excludeWallId) continue;
      for (const endpoint of [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ]) {
        if (Math.hypot(endpoint.x - point.x, endpoint.y - point.y) <= 2) {
          return { ...endpoint };
        }
      }
    }
    return target;
  }

  function canvasPoint(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 50, y: 50 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clampPercent(((event.clientX - rect.left) / rect.width) * 100),
      y: clampPercent(((event.clientY - rect.top) / rect.height) * 100),
    };
  }

  function handleCanvasPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (mode !== 'edit' || tool === 'select') return;
    const start = snapPoint(canvasPoint(event));
    setDrawStart(start);
    setDrawPreview(start);
    setSelectedDrawingId(null);
    setSelectedPk(null);

    const move = (moveEvent: PointerEvent) => setDrawPreview(snapPoint(canvasPoint(moveEvent)));
    const up = (upEvent: PointerEvent) => {
      const end = snapPoint(canvasPoint(upEvent));
      if (tool === 'wall') {
        if (Math.hypot(end.x - start.x, end.y - start.y) > 1) {
          setDrawing((current) => ({
            ...current,
            walls: [
              ...current.walls,
              {
                id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x1: start.x,
                y1: start.y,
                x2: end.x,
                y2: end.y,
              },
            ],
          }));
          setDrawingDirty(true);
        }
      } else {
        const x = Math.min(start.x, end.x);
        const y = Math.min(start.y, end.y);
        const width = Math.abs(end.x - start.x);
        const height = Math.abs(end.y - start.y);
        if (width > 2 && height > 2) {
          setDrawing((current) => ({
            ...current,
            rooms: [
              ...current.rooms,
              {
                id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                x,
                y,
                width,
                height,
                label: `房间 ${current.rooms.length + 1}`,
              },
            ],
          }));
          setDrawingDirty(true);
        }
      }
      setDrawStart(null);
      setDrawPreview(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function clearDrawing(): void {
    setDrawing({ walls: [], rooms: [] });
    setDrawingDirty(true);
    setSelectedDrawingId(null);
  }

  function updateRoomLabel(id: string, label: string): void {
    setDrawing((current) => ({
      ...current,
      rooms: current.rooms.map((room) => (room.id === id ? { ...room, label } : room)),
    }));
    setDrawingDirty(true);
  }

  function removeDrawingItem(): void {
    if (!selectedDrawingId) return;
    setDrawing((current) => ({
      walls: current.walls.filter((wall) => wall.id !== selectedDrawingId),
      rooms: current.rooms.filter((room) => room.id !== selectedDrawingId),
    }));
    setDrawingDirty(true);
    setSelectedDrawingId(null);
  }

  function startRoomDrag(
    event: ReactPointerEvent<SVGGElement>,
    room: { id: string; x: number; y: number; width: number; height: number },
  ): void {
    if (mode !== 'edit' || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedDrawingId(room.id);
    setSelectedPk(null);
    const start = canvasPoint(event);
    const origin = { x: room.x, y: room.y };
    const move = (moveEvent: PointerEvent) => {
      const point = canvasPoint(moveEvent);
      const x = Math.min(Math.max(snapValue(origin.x + point.x - start.x), 0), 100 - room.width);
      const y = Math.min(Math.max(snapValue(origin.y + point.y - start.y), 0), 100 - room.height);
      setDrawing((current) => ({
        ...current,
        rooms: current.rooms.map((item) => (item.id === room.id ? { ...item, x, y } : item)),
      }));
      setDrawingDirty(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function startRoomResize(
    event: ReactPointerEvent<SVGRectElement>,
    room: { id: string; x: number; y: number; width: number; height: number },
  ): void {
    if (mode !== 'edit' || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    const move = (moveEvent: PointerEvent) => {
      const point = canvasPoint(moveEvent);
      const width = Math.min(Math.max(snapValue(point.x) - room.x, 2), 100 - room.x);
      const height = Math.min(Math.max(snapValue(point.y) - room.y, 2), 100 - room.y);
      setDrawing((current) => ({
        ...current,
        rooms: current.rooms.map((item) =>
          item.id === room.id ? { ...item, width, height } : item,
        ),
      }));
      setDrawingDirty(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function startWallDrag(
    event: ReactPointerEvent<SVGGElement>,
    wall: { id: string; x1: number; y1: number; x2: number; y2: number },
  ): void {
    if (mode !== 'edit' || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedDrawingId(wall.id);
    setSelectedPk(null);
    const start = canvasPoint(event);
    const origin = { x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 };
    const move = (moveEvent: PointerEvent) => {
      const point = canvasPoint(moveEvent);
      const dx = snapValue(point.x - start.x);
      const dy = snapValue(point.y - start.y);
      const clampX = (value: number) => Math.min(Math.max(value, 0), 100);
      const clampY = (value: number) => Math.min(Math.max(value, 0), 100);
      setDrawing((current) => ({
        ...current,
        walls: current.walls.map((item) =>
          item.id === wall.id
            ? {
                ...item,
                x1: clampX(origin.x1 + dx),
                y1: clampY(origin.y1 + dy),
                x2: clampX(origin.x2 + dx),
                y2: clampY(origin.y2 + dy),
              }
            : item,
        ),
      }));
      setDrawingDirty(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function startWallEndpoint(
    event: ReactPointerEvent<SVGCircleElement>,
    wall: { id: string; x1: number; y1: number; x2: number; y2: number },
    edge: 'start' | 'end',
  ): void {
    if (mode !== 'edit' || tool !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    const move = (moveEvent: PointerEvent) => {
      const point = snapPoint(canvasPoint(moveEvent), wall.id);
      setDrawing((current) => ({
        ...current,
        walls: current.walls.map((item) =>
          item.id === wall.id
            ? edge === 'start'
              ? { ...item, x1: point.x, y1: point.y }
              : { ...item, x2: point.x, y2: point.y }
            : item,
        ),
      }));
      setDrawingDirty(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function openAddFloor(): void {
    if (!scene) return;
    const maxFloor = Math.max(scene.floorNo || 1, ...scene.floors.map((floor) => floor.floorNo));
    const group = scene.groupName || scene.name;
    setNewFloorGroup(group);
    setNewFloorNo(String(maxFloor + 1));
    setNewFloorName(`${group} ${maxFloor + 1}F`);
    setAddFloorOpen(true);
  }

  function switchFloor(targetId: number): void {
    if (targetId === scenePk) return;
    if (dirty && !window.confirm('当前场景有未保存修改，确定切换楼层？')) return;
    navigate(`/scenes/${targetId}`);
  }

  async function handleCreateFloor(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!scene) return;
    if (dirty && !window.confirm('当前场景有未保存修改，创建楼层后将离开本页，确定继续？')) {
      return;
    }
    const group = newFloorGroup.trim();
    if (!group) {
      toast('请填写建筑 / 楼层组', 'error');
      return;
    }
    const targetFloor = Number(newFloorNo);
    if (!Number.isInteger(targetFloor) || targetFloor < 1 || targetFloor > 999) {
      toast('楼层号需为 1-999 的整数', 'error');
      return;
    }
    if (scene.floors.some((floor) => floor.id !== scenePk && floor.floorNo === targetFloor)) {
      toast(`该分组已存在 ${targetFloor}F`, 'error');
      return;
    }
    setCreatingFloor(true);
    try {
      if (scene.groupName !== group) {
        await apiRequest(`/scenes/${scenePk}`, {
          method: 'PUT',
          body: { groupName: group, floorNo: scene.floorNo || 1 },
        });
      }
      const created = await apiRequest<SceneDetail>('/scenes', {
        method: 'POST',
        body: {
          name: newFloorName.trim() || `${group} ${targetFloor}F`,
          groupName: group,
          floorNo: targetFloor,
        },
      });
      toast('楼层已创建');
      setAddFloorOpen(false);
      void mutate();
      navigate(`/scenes/${created.id}`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '创建楼层失败', 'error');
    } finally {
      setCreatingFloor(false);
    }
  }

  async function handleImageUpload(file: File | undefined): Promise<void> {
    if (!file) return;
    setUploading(true);
    try {
      const full = await compressImage(file, 1600, 1200, 0.82);
      const thumb = await compressImage(file, 360, 240, 0.72);
      setBackground({
        dataUrl: full.dataUrl,
        thumb: thumb.dataUrl,
        fileName: file.name,
        width: full.width,
        height: full.height,
      });
      setBgDirty(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : '图片处理失败', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleSave(): Promise<void> {
    if (!scene || !name.trim()) {
      toast('请填写场景名称', 'error');
      return;
    }
    setSaving(true);
    try {
      const body: SceneInput = {
        name: name.trim(),
        description: description.trim() || null,
        groupName: groupName.trim() || null,
        floorNo,
      };
      if (bgDirty) {
        body.backgroundData = background.dataUrl;
        body.thumbnailData = background.thumb;
        body.backgroundName = background.fileName;
        body.width = background.width;
        body.height = background.height;
      }
      if (drawingDirty) {
        body.drawing = drawing;
      }
      let latest = await apiRequest<SceneDetail>(`/scenes/${scenePk}`, { method: 'PUT', body });
      if (layoutDirty) {
        latest = await apiRequest<SceneDetail>(`/scenes/${scenePk}/layout`, {
          method: 'PUT',
          body: {
            devices: layout.map((item) => ({
              devicePk: item.devicePk,
              x: item.x,
              y: item.y,
              label: item.label ?? null,
              icon: item.icon ?? null,
            })),
          },
        });
      }
      // 先把服务端最新场景写入缓存，再清除 dirty，避免同步 effect 用旧缓存回滚画面
      await mutate(latest, { revalidate: false });
      toast('场景已保存');
      setLayoutDirty(false);
      setBgDirty(false);
      setDrawingDirty(false);
      setMetaDirty(false);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleExport(): Promise<void> {
    setExporting(true);
    try {
      await exportScenePng({
        background: background.dataUrl,
        width: background.width,
        height: background.height,
        title: name || scene?.name || '数字孪生场景',
        walls: drawing.walls,
        rooms: drawing.rooms,
        markers: layout.map((item) => {
          const meta = metaFor(item.devicePk);
          return {
            x: item.x,
            y: item.y,
            label: item.label || meta.deviceName,
            status: meta.status,
          };
        }),
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="panel px-4 py-16 text-center text-[13px] text-slate-400">正在加载场景…</div>
    );
  }
  if (!scene) {
    return (
      <div className="panel">
        <EmptyState
          icon={<MapPin size={16} />}
          title={error instanceof ApiError && error.status === 404 ? '场景不存在' : '场景加载失败'}
          description={error instanceof Error ? error.message : '请稍后重试。'}
          action={
            <Link to="/scenes" className="btn btn-ghost">
              返回场景列表
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/scenes" className="hover:text-slate-600">
              数字孪生
            </Link>
            <span>/</span>
            <span className="truncate">{scene.name}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {mode === 'edit' ? (
              <input
                className="input h-9 w-[280px] text-[16px] font-semibold"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setMetaDirty(true);
                }}
                maxLength={64}
              />
            ) : (
              <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">
                {scene.name}
              </h1>
            )}
            {dirty && <Badge tone="amber">有未保存修改</Badge>}
          </div>
          <p className="mt-1 text-[12px] text-slate-500">
            {scene.description || '平面图数字孪生：拖拽设备到平面图上，实时查看状态与遥测。'}
          </p>
          {(scene.floors.length > 1 || scene.groupName || canManage) && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {scene.groupName && (
                <span className="mr-1 flex items-center gap-1 text-[11px] text-slate-400">
                  <Building2 size={12} />
                  {scene.groupName}
                </span>
              )}
              {scene.floors.map((floor) => (
                <button
                  key={floor.id}
                  className={clsx(
                    'flex items-center gap-1 rounded-xs border px-2 py-1 text-[11px] transition-colors',
                    floor.id === scenePk
                      ? 'border-teal-500 bg-teal-50 text-teal-700'
                      : 'border-mist-200 text-slate-500 hover:border-mist-300',
                  )}
                  onClick={() => switchFloor(floor.id)}
                  title={`${floor.name} · ${floor.deviceCount} 台设备`}
                >
                  <span className="data-num font-medium">{floor.floorNo}F</span>
                  <span className="max-w-[90px] truncate text-[10px] opacity-70">{floor.name}</span>
                </button>
              ))}
              {canManage && (
                <button
                  className="flex items-center gap-1 rounded-xs border border-dashed border-mist-300 px-2 py-1 text-[11px] text-slate-500 hover:border-teal-300 hover:text-teal-700"
                  onClick={openAddFloor}
                >
                  <Plus size={11} />
                  添加楼层
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/scenes" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回
          </Link>
          {canManage && (
            <button
              className="btn btn-ghost"
              onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')}
            >
              {mode === 'edit' ? '预览模式' : '编辑模式'}
            </button>
          )}
          {mode === 'edit' && (
            <>
              <button
                className="btn btn-ghost"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                <ImagePlus size={14} />
                {uploading ? '处理中…' : '上传平面图'}
              </button>
              <button
                className="btn btn-primary"
                onClick={() => void handleSave()}
                disabled={saving || !dirty}
                title={dirty ? undefined : '没有未保存的修改'}
              >
                <Save size={14} />
                {saving ? '保存中…' : '保存场景'}
              </button>
            </>
          )}
          {canManage && (
            <button className="btn btn-ghost" onClick={() => setShareOpen(true)}>
              <Share2 size={14} />
              分享
            </button>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            <Download size={14} />
            {exporting ? '导出中…' : '导出 PNG'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => void handleImageUpload(event.target.files?.[0])}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[280px_1fr_300px]">
        {mode === 'edit' && (
          <aside className="panel flex max-h-[720px] flex-col overflow-hidden">
            <div className="border-b border-mist-200 px-3 py-2.5">
              <div className="panel-title">设备库</div>
              <input
                className="input mt-2 h-8 text-[12px]"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索设备 / DeviceId"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filteredDevices.length === 0 ? (
                <p className="px-2 py-6 text-center text-[12px] text-slate-400">
                  暂无设备，请先在设备管理中注册。
                </p>
              ) : (
                filteredDevices.map((device) => {
                  const placed = layout.some((item) => item.devicePk === device.id);
                  const meta = statusMeta[device.status];
                  return (
                    <div
                      key={device.id}
                      draggable
                      onDragStart={(event) => handleDragStart(event, device)}
                      className="group mb-1.5 flex cursor-grab items-center justify-between gap-2 rounded-xs border border-mist-200 bg-white px-2.5 py-2 active:cursor-grabbing"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={clsx('status-dot', meta.dot)} />
                          <span className="truncate text-[12px] font-medium text-ink-900">
                            {device.deviceName}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {device.productName} · {meta.label}
                        </div>
                      </div>
                      <button
                        className={clsx(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border transition-colors',
                          placed
                            ? 'border-teal-100 bg-teal-50 text-teal-700'
                            : 'border-mist-200 text-slate-400 hover:border-teal-200 hover:text-teal-700',
                        )}
                        onClick={() => addDevice(device)}
                        title={placed ? '已在场景中' : '放到平面图中心'}
                        aria-label={`添加设备 ${device.deviceName}`}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div className="border-t border-mist-200 px-3 py-2 text-[11px] text-slate-400">
              拖拽设备到平面图，或点击 + 放到中心。
            </div>
          </aside>
        )}

        <div className={clsx('min-w-0', mode !== 'edit' && 'xl:col-span-2')}>
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <Move size={13} />
                <span>{mode === 'edit' ? '拖动设备节点调整位置' : '点击设备节点查看详情'}</span>
                {mode === 'edit' && (
                  <div className="flex items-center gap-1 pl-1">
                    {[
                      { key: 'select' as const, label: '选择' },
                      { key: 'wall' as const, label: '墙体' },
                      { key: 'room' as const, label: '房间' },
                    ].map((item) => (
                      <button
                        key={item.key}
                        className={clsx(
                          'rounded-xs border px-2 py-1 text-[11px] transition-colors',
                          tool === item.key
                            ? 'border-teal-500 bg-teal-50 text-teal-700'
                            : 'border-mist-200 text-slate-500 hover:border-mist-300',
                        )}
                        onClick={() => {
                          setTool(item.key);
                          setSelectedDrawingId(null);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                    {(drawing.walls.length > 0 || drawing.rooms.length > 0) && (
                      <button
                        className="rounded-xs border border-coral-100 px-2 py-1 text-[11px] text-coral-600 hover:bg-coral-100/30"
                        onClick={clearDrawing}
                      >
                        清空绘制
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-1 text-slate-500">
                  <button
                    className="rounded-xs border border-mist-200 px-1.5 py-0.5 hover:border-mist-300"
                    onClick={() => setZoom((current) => Math.max(0.5, current - 0.25))}
                    aria-label="缩小画布"
                  >
                    −
                  </button>
                  <span className="data-num w-10 text-center">{Math.round(zoom * 100)}%</span>
                  <button
                    className="rounded-xs border border-mist-200 px-1.5 py-0.5 hover:border-mist-300"
                    onClick={() => setZoom((current) => Math.min(2, current + 0.25))}
                    aria-label="放大画布"
                  >
                    +
                  </button>
                  <button
                    className="rounded-xs border border-mist-200 px-1.5 py-0.5 hover:border-mist-300"
                    onClick={() => setZoom(1)}
                  >
                    适应
                  </button>
                </div>
                <button
                  className={clsx(
                    'flex items-center gap-1 rounded-xs border px-2 py-1 text-[11px] transition-colors',
                    showTelemetry
                      ? 'border-teal-500 bg-teal-50 text-teal-700'
                      : 'border-mist-200 text-slate-500 hover:border-mist-300',
                  )}
                  onClick={() => setShowTelemetry((current) => !current)}
                  title="在设备节点下方显示最新遥测"
                >
                  <Activity size={12} />
                  遥测
                </button>
                <button
                  className={clsx(
                    'flex items-center gap-1 rounded-xs border px-2 py-1 text-[11px] transition-colors',
                    soundEnabled
                      ? 'border-teal-500 bg-teal-50 text-teal-700'
                      : 'border-mist-200 text-slate-500 hover:border-mist-300',
                  )}
                  onClick={() => {
                    if (!soundEnabled) {
                      try {
                        audioRef.current ??= new AudioContext();
                        void audioRef.current.resume();
                      } catch {
                        // ignore
                      }
                    }
                    setSoundEnabled((current) => !current);
                  }}
                  title={soundEnabled ? '关闭新告警提示音' : '开启新告警提示音'}
                >
                  {soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
                  告警声
                </button>
                {mode === 'edit' && layout.length > 0 && (
                  <select
                    className="input h-7 w-[118px] text-[11px]"
                    value=""
                    onChange={(event) => {
                      const value = event.target.value as
                        'grid' | 'horizontal' | 'vertical' | 'center-x' | 'center-y' | '';
                      if (value) applyLayoutPreset(value);
                      event.currentTarget.value = '';
                    }}
                    title="批量整理设备节点位置"
                  >
                    <option value="">整理布局</option>
                    <option value="grid">网格对齐</option>
                    <option value="horizontal">水平等距</option>
                    <option value="vertical">垂直等距</option>
                    <option value="center-x">水平居中</option>
                    <option value="center-y">垂直居中</option>
                  </select>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {(['online', 'offline', 'inactive', 'disabled'] as DeviceStatus[]).map((status) => (
                  <span key={status} className="flex items-center gap-1 text-slate-500">
                    <span className={clsx('status-dot', statusMeta[status].dot)} />
                    {statusMeta[status].label} {statusCounts[status] ?? 0}
                  </span>
                ))}
                {(sceneAlarms?.length ?? 0) > 0 && (
                  <Link
                    to="/alarms?status=active"
                    className="flex items-center gap-1 rounded-xs bg-coral-100/40 px-1.5 py-0.5 text-coral-600 hover:underline"
                    title="查看未清除告警"
                  >
                    <BellRing size={11} />
                    告警 {sceneAlarms?.length}
                  </Link>
                )}
              </div>
            </div>
            <div className="overflow-auto p-3">
              <div style={{ width: `${zoom * 100}%` }}>
                <div
                  ref={canvasRef}
                  className="relative w-full select-none overflow-hidden rounded-xs border border-mist-200 bg-white"
                  style={{
                    aspectRatio: `${background.width} / ${background.height}`,
                    backgroundImage:
                      'linear-gradient(#eef4f4 1px, transparent 1px), linear-gradient(90deg, #eef4f4 1px, transparent 1px)',
                    backgroundSize: '32px 32px',
                  }}
                  onDragOver={(event) => {
                    if (mode === 'edit') event.preventDefault();
                  }}
                  onDrop={handleDrop}
                  onPointerDown={handleCanvasPointerDown}
                  onClick={() => {
                    setSelectedPk(null);
                    setSelectedDrawingId(null);
                  }}
                >
                  {background.dataUrl && (
                    <img
                      src={background.dataUrl}
                      alt={background.fileName ?? scene.name}
                      className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                      draggable={false}
                    />
                  )}
                  <svg
                    className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    {drawing.rooms.map((room) => (
                      <g
                        key={room.id}
                        className={clsx(
                          mode === 'edit' && tool === 'select'
                            ? 'pointer-events-auto cursor-pointer'
                            : 'pointer-events-none',
                        )}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedPk(null);
                          setSelectedDrawingId(room.id);
                        }}
                        onPointerDown={(event) => startRoomDrag(event, room)}
                      >
                        <rect
                          x={room.x}
                          y={room.y}
                          width={room.width}
                          height={room.height}
                          fill="rgba(18,145,143,0.08)"
                          stroke={selectedDrawingId === room.id ? '#12918f' : '#0e7c7b'}
                          strokeWidth={selectedDrawingId === room.id ? 2.2 : 1.5}
                          vectorEffect="non-scaling-stroke"
                        />
                        <text
                          x={room.x + 1}
                          y={room.y + 3.2}
                          fontSize={2.6}
                          fill="#0a6463"
                          className="pointer-events-none select-none"
                        >
                          {room.label}
                        </text>
                        {selectedDrawingId === room.id && mode === 'edit' && tool === 'select' && (
                          <rect
                            x={room.x + room.width - 1.8}
                            y={room.y + room.height - 1.8}
                            width={3.6}
                            height={3.6}
                            fill="#12918f"
                            stroke="#ffffff"
                            strokeWidth={0.6}
                            vectorEffect="non-scaling-stroke"
                            className="pointer-events-auto cursor-nwse-resize"
                            onPointerDown={(event) => startRoomResize(event, room)}
                          />
                        )}
                      </g>
                    ))}
                    {drawing.walls.map((wall) => (
                      <g
                        key={wall.id}
                        className={clsx(
                          mode === 'edit' && tool === 'select'
                            ? 'pointer-events-auto cursor-pointer'
                            : 'pointer-events-none',
                        )}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedPk(null);
                          setSelectedDrawingId(wall.id);
                        }}
                        onPointerDown={(event) => startWallDrag(event, wall)}
                      >
                        <line
                          x1={wall.x1}
                          y1={wall.y1}
                          x2={wall.x2}
                          y2={wall.y2}
                          stroke="transparent"
                          strokeWidth={8}
                          vectorEffect="non-scaling-stroke"
                        />
                        <line
                          x1={wall.x1}
                          y1={wall.y1}
                          x2={wall.x2}
                          y2={wall.y2}
                          stroke={selectedDrawingId === wall.id ? '#12918f' : '#0b1f33'}
                          strokeWidth={selectedDrawingId === wall.id ? 2.6 : 2}
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        {selectedDrawingId === wall.id && mode === 'edit' && tool === 'select' && (
                          <>
                            <circle
                              cx={wall.x1}
                              cy={wall.y1}
                              r={1.8}
                              fill="#ffffff"
                              stroke="#12918f"
                              strokeWidth={0.7}
                              vectorEffect="non-scaling-stroke"
                              className="pointer-events-auto cursor-crosshair"
                              onPointerDown={(event) => startWallEndpoint(event, wall, 'start')}
                            />
                            <circle
                              cx={wall.x2}
                              cy={wall.y2}
                              r={1.8}
                              fill="#ffffff"
                              stroke="#12918f"
                              strokeWidth={0.7}
                              vectorEffect="non-scaling-stroke"
                              className="pointer-events-auto cursor-crosshair"
                              onPointerDown={(event) => startWallEndpoint(event, wall, 'end')}
                            />
                          </>
                        )}
                      </g>
                    ))}
                    {drawStart && drawPreview && tool === 'wall' && (
                      <line
                        x1={drawStart.x}
                        y1={drawStart.y}
                        x2={drawPreview.x}
                        y2={drawPreview.y}
                        stroke="#12918f"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {drawStart && drawPreview && tool === 'room' && (
                      <rect
                        x={Math.min(drawStart.x, drawPreview.x)}
                        y={Math.min(drawStart.y, drawPreview.y)}
                        width={Math.abs(drawPreview.x - drawStart.x)}
                        height={Math.abs(drawPreview.y - drawStart.y)}
                        fill="rgba(18,145,143,0.06)"
                        stroke="#12918f"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>

                  {layout.map((item) => {
                    const meta = metaFor(item.devicePk);
                    const Icon = deviceIcon(meta.deviceName, meta.productName);
                    const status = statusMeta[meta.status];
                    const label = item.label || meta.deviceName;
                    const alarms = alarmMap.get(item.devicePk) ?? [];
                    const worst = alarms[0];
                    const telemetry = telemetryMap.get(item.devicePk);
                    return (
                      <button
                        key={item.devicePk}
                        className={clsx(
                          'absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1',
                          mode === 'edit' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                        )}
                        style={{
                          left: `${item.x}%`,
                          top: `${item.y}%`,
                          pointerEvents: mode === 'edit' && tool !== 'select' ? 'none' : 'auto',
                        }}
                        onPointerDown={(event) => startMarkerDrag(event, item.devicePk)}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedDrawingId(null);
                          setSelectedPk(item.devicePk);
                        }}
                        title={`${meta.deviceName} · ${status.label}${
                          worst ? ` · ${alarmMeta[worst.level].label}告警 ${alarms.length}` : ''
                        }`}
                      >
                        <span
                          className={clsx(
                            'relative flex h-8 w-8 items-center justify-center rounded-full border-2 bg-white shadow-md transition-transform',
                            status.ring,
                            selectedPk === item.devicePk && 'scale-110 ring-2 ring-teal-200',
                          )}
                        >
                          {worst && (
                            <span className="scene-alarm-ring pointer-events-none absolute -inset-1 rounded-full border-2 border-coral-500/70" />
                          )}
                          <Icon size={15} className="text-ink-900" />
                          {alarms.length > 0 && (
                            <span
                              className={clsx(
                                'absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white px-1 text-[9px] font-semibold leading-none text-white shadow',
                                alarmMeta[worst!.level].dot,
                              )}
                            >
                              {alarms.length}
                            </span>
                          )}
                        </span>
                        <span className="max-w-[120px] truncate rounded-[2px] bg-ink-950/70 px-1.5 py-0.5 text-[10px] text-white">
                          {label}
                        </span>
                        {showTelemetry && telemetry && telemetry.values.length > 0 && (
                          <span className="max-w-[160px] truncate rounded-[2px] border border-mist-200 bg-white/95 px-1.5 py-0.5 text-[9px] text-slate-600 shadow-sm">
                            {telemetry.values
                              .slice(0, 2)
                              .map(
                                (value) =>
                                  `${value.name} ${formatTelemetryValue(value.value)}${
                                    value.unit ? value.unit : ''
                                  }`,
                              )
                              .join(' · ')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {layout.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <p className="rounded-xs bg-white/85 px-4 py-3 text-center text-[12px] text-slate-400">
                        {mode === 'edit'
                          ? '从左侧拖入设备，或上传房间平面图作为底图'
                          : '该场景还没有设备节点'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="panel max-h-[720px] overflow-y-auto p-4">
          {selectedDrawingId && (selectedRoom || selectedWall) ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[14px] font-semibold text-ink-900">
                    {selectedRoom ? '房间' : '墙体'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {selectedDrawingId}
                  </div>
                </div>
                {mode === 'edit' && (
                  <div className="flex items-center gap-1">
                    <button className="btn btn-ghost h-7" onClick={copySelectedDrawing}>
                      <Copy size={13} />
                      复制
                    </button>
                    <button
                      className="btn btn-ghost h-7 text-coral-600"
                      onClick={removeDrawingItem}
                    >
                      <Trash2 size={13} />
                      删除
                    </button>
                  </div>
                )}
              </div>
              {selectedRoom && (
                <>
                  <div>
                    <label className="label">房间名称</label>
                    <input
                      className="input h-8"
                      value={selectedRoom.label}
                      onChange={(event) => updateRoomLabel(selectedRoom.id, event.target.value)}
                      disabled={mode !== 'edit'}
                      maxLength={64}
                    />
                  </div>
                  <div className="data-num text-[11px] text-slate-400">
                    位置 {selectedRoom.x.toFixed(1)}% , {selectedRoom.y.toFixed(1)}% · 尺寸{' '}
                    {selectedRoom.width.toFixed(1)}% × {selectedRoom.height.toFixed(1)}%
                  </div>
                </>
              )}
              {selectedWall && (
                <div className="data-num text-[11px] text-slate-400">
                  ({selectedWall.x1.toFixed(1)}% , {selectedWall.y1.toFixed(1)}%) → (
                  {selectedWall.x2.toFixed(1)}% , {selectedWall.y2.toFixed(1)}%)
                </div>
              )}
              <div className="rounded-xs border border-dashed border-mist-200 px-3 py-3 text-[11px] leading-relaxed text-slate-400">
                切换到「选择」工具后可点击房间/墙体进行编辑或删除；Ctrl / ⌘ + C、Ctrl / ⌘ + V
                可复制粘贴房间或墙体。设备节点可用上方「整理布局」批量对齐与等距分布。
              </div>
            </div>
          ) : selectedPk && selectedMeta ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[14px] font-semibold text-ink-900">
                    {selectedMeta.deviceName}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {selectedMeta.deviceId}
                  </div>
                </div>
                <Badge tone={statusMeta[selectedMeta.status].badge}>
                  {statusMeta[selectedMeta.status].label}
                </Badge>
              </div>
              <dl className="space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">产品</dt>
                  <dd className="truncate text-right text-ink-900">{selectedMeta.productName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">最近活跃</dt>
                  <dd className="text-right text-ink-900">{selectedMeta.lastSeenAt ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">位置</dt>
                  <dd className="data-num text-right text-ink-900">
                    {selectedLayout
                      ? `${selectedLayout.x.toFixed(1)}% , ${selectedLayout.y.toFixed(1)}%`
                      : '—'}
                  </dd>
                </div>
              </dl>

              {selectedAlarms.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <BellRing size={11} className="text-coral-600" />
                      未清除告警
                    </span>
                    <Link
                      to={`/alarms?status=active&keyword=${encodeURIComponent(
                        selectedMeta.deviceId,
                      )}`}
                      className="text-teal-700 hover:underline"
                    >
                      查看全部
                    </Link>
                  </div>
                  {selectedAlarms.slice(0, 3).map((alarm) => (
                    <div
                      key={alarm.id}
                      className="rounded-xs border border-coral-100 bg-coral-100/20 px-2 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={alarmMeta[alarm.level].tone}>
                          {alarmMeta[alarm.level].label}
                        </Badge>
                        <span className="text-[10px] text-slate-400">{alarm.lastAt}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600">
                        {alarm.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {latest && latest.items.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] text-slate-400">最新遥测</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {latest.items.slice(0, 6).map((item) => (
                      <div key={item.identifier} className="rounded-xs bg-mist-50 px-2 py-1.5">
                        <div className="text-[10px] text-slate-400">{item.name}</div>
                        <div className="data-num truncate text-[12px] text-ink-900">
                          {item.value === null || item.value === undefined
                            ? '—'
                            : typeof item.value === 'object'
                              ? JSON.stringify(item.value)
                              : String(item.value)}
                          {item.unit ? ` ${item.unit}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'edit' && (
                <div>
                  <label className="label">场景内标签</label>
                  <input
                    className="input h-8 text-[12px]"
                    value={selectedLayout?.label ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLayout((current) =>
                        current.map((item) =>
                          item.devicePk === selectedPk ? { ...item, label: value } : item,
                        ),
                      );
                      setLayoutDirty(true);
                    }}
                    placeholder={selectedMeta.deviceName}
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <Link to={`/devices/${selectedPk}`} className="btn btn-ghost h-8 flex-1">
                  设备详情
                </Link>
                {mode === 'edit' && (
                  <button className="btn btn-ghost h-8 text-coral-600" onClick={removeSelected}>
                    <Trash2 size={13} />
                    移出场景
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xs border border-teal-100 bg-teal-50 text-teal-700">
                  <MapPin size={16} />
                </span>
                <div>
                  <div className="text-[13px] font-medium text-ink-900">场景信息</div>
                  <div className="text-[11px] text-slate-400">{layout.length} 个设备节点</div>
                </div>
              </div>
              <div className="space-y-2 text-[12px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">平面图</span>
                  <span className="truncate text-ink-900">{background.fileName ?? '未上传'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">画布尺寸</span>
                  <span className="data-num text-ink-900">
                    {background.width} × {background.height}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">最近保存</span>
                  <span className="text-ink-900">{scene.updatedAt}</span>
                </div>
              </div>
              {mode === 'edit' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">建筑 / 楼层组</label>
                    <input
                      className="input h-8 text-[12px]"
                      value={groupName}
                      onChange={(event) => {
                        setGroupName(event.target.value);
                        setMetaDirty(true);
                      }}
                      placeholder="留空不分组"
                      maxLength={64}
                    />
                  </div>
                  <div>
                    <label className="label">楼层号</label>
                    <input
                      className="input h-8 text-[12px]"
                      type="number"
                      min={1}
                      max={999}
                      value={floorNo}
                      onChange={(event) => {
                        setFloorNo(Math.min(999, Math.max(1, Number(event.target.value) || 1)));
                        setMetaDirty(true);
                      }}
                    />
                  </div>
                </div>
              )}
              {mode === 'edit' && (
                <div>
                  <label className="label">场景描述</label>
                  <textarea
                    className="input h-[64px] resize-none py-2 text-[12px]"
                    value={description}
                    onChange={(event) => {
                      setDescription(event.target.value);
                      setMetaDirty(true);
                    }}
                    maxLength={255}
                  />
                </div>
              )}
              <div className="rounded-xs border border-dashed border-mist-200 px-3 py-3 text-[11px] leading-relaxed text-slate-400">
                提示：设备状态通过 SSE
                实时更新；编辑模式下可拖动节点调整位置，保存后会持久化布局与平面图。
              </div>
            </div>
          )}
        </aside>
      </div>

      <Modal
        open={addFloorOpen}
        title="添加楼层"
        description="新楼层会创建为同组场景，并与当前场景一起出现在楼层切换中。"
        onClose={() => setAddFloorOpen(false)}
        footer={
          <>
            <button
              className="btn btn-ghost"
              onClick={() => setAddFloorOpen(false)}
              disabled={creatingFloor}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              form="floor-form"
              type="submit"
              disabled={creatingFloor}
            >
              {creatingFloor ? '创建中…' : '创建楼层'}
            </button>
          </>
        }
      >
        <form id="floor-form" className="space-y-3.5" onSubmit={handleCreateFloor}>
          <div>
            <label className="label">建筑 / 楼层组</label>
            <input
              className="input"
              value={newFloorGroup}
              onChange={(event) => setNewFloorGroup(event.target.value)}
              placeholder="如：1号楼"
              maxLength={64}
              required
            />
            <p className="mt-1 text-[11px] text-slate-400">当前场景未分组时会一并归入该组。</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">楼层号</label>
              <input
                className="input"
                type="number"
                min={1}
                max={999}
                value={newFloorNo}
                onChange={(event) => setNewFloorNo(event.target.value)}
                required
              />
            </div>
            <div>
              <label className="label">楼层名称</label>
              <input
                className="input"
                value={newFloorName}
                onChange={(event) => setNewFloorName(event.target.value)}
                placeholder="如：1号楼 3F"
                maxLength={64}
              />
            </div>
          </div>
        </form>
      </Modal>

      <SceneShareModal
        open={shareOpen}
        sceneId={scenePk}
        sceneName={name || scene.name}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
