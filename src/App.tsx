import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  MousePointer2, 
  Circle, 
  Minus, 
  Undo2, 
  RotateCcw, 
  Settings, 
  CheckCircle2, 
  AlertCircle,
  Target,
  Trash2,
  X
} from 'lucide-react';

const TOOLS = {
  SELECT: 'select',
  POINT: 'point',
  SEGMENT: 'segment',
  CIRCLE: 'circle'
};

const LEVELS = [
  {
    id: 'equilateral_triangle',
    title: '命題 I.1：等邊三角形',
    description: '在已知線段 AB 上，作出一個等邊三角形。提示：利用兩個圓的交點作為第三個頂點。',
    initial: {
      points: [
        { id: 'A', x: 300, y: 400, label: 'A' },
        { id: 'B', x: 500, y: 400, label: 'B' }
      ],
      lines: [{ id: 'L1', p1: 'A', p2: 'B' }],
      circles: []
    },
    validate: (state) => {
      const A = state.points.find(p => p.label === 'A');
      const B = state.points.find(p => p.label === 'B');
      if (!A || !B) return { success: false, message: '基礎點 A 或 B 遺失' };
      
      const distAB = Math.hypot(A.x - B.x, A.y - B.y);
      const otherPoints = state.points.filter(p => p.id !== A.id && p.id !== B.id);
      
      const foundC = otherPoints.find(p => {
        const dA = Math.hypot(p.x - A.x, p.y - A.y);
        const dB = Math.hypot(p.x - B.x, p.y - B.y);
        return Math.abs(dA - distAB) < 3 && Math.abs(dB - distAB) < 3;
      });
      
      if (!foundC) return { success: false, message: '尚未找到正確的頂點 C (必須與 A, B 等距)' };
      
      const hasAC = state.lines.some(l => (l.p1 === A.id && l.p2 === foundC.id) || (l.p2 === A.id && l.p1 === foundC.id));
      const hasBC = state.lines.some(l => (l.p1 === B.id && l.p2 === foundC.id) || (l.p2 === B.id && l.p1 === foundC.id));
      
      return (hasAC && hasBC) 
        ? { success: true, message: '完美！等邊三角形作圖成功。' } 
        : { success: false, message: '頂點已找到，請連接線段完成三角形。' };
    }
  }
];

export default function App() {
  const [tool, setTool] = useState(TOOLS.POINT);
  const [elements, setElements] = useState(LEVELS[0].initial);
  const [history, setHistory] = useState([]);
  const [activeLevelIdx, setActiveLevelIdx] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [feedback, setFeedback] = useState({ show: false, success: false, message: '' });
  const [activePointId, setActivePointId] = useState(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0, type: 'raw' });
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [showConfirmClear, setShowConfirmClear] = useState(false);

  const canvasRef = useRef(null);

  // --- 幾何核心計算 ---
  const getDist = (p1, p2) => Math.hypot(p1.x - p2.x, p1.y - p2.y);

  const getCircleCircleIntersection = (c1, c2) => {
    const d = getDist(c1, c2);
    if (d > c1.r + c2.r || d < Math.abs(c1.r - c2.r) || d === 0) return [];
    const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
    const x2 = c1.x + a * (c2.x - c1.x) / d;
    const y2 = c1.y + a * (c2.y - c1.y) / d;
    return [
      { x: x2 + h * (c2.y - c1.y) / d, y: y2 - h * (c2.x - c1.x) / d },
      { x: x2 - h * (c2.y - c1.y) / d, y: y2 + h * (c2.x - c1.x) / d }
    ];
  };

  const getLineCircleIntersection = (p1, p2, center, r) => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const A = dx * dx + dy * dy;
    const B = 2 * (dx * (p1.x - center.x) + dy * (p1.y - center.y));
    const C = (p1.x - center.x) ** 2 + (p1.y - center.y) ** 2 - r * r;
    const det = B * B - 4 * A * C;
    if (det < 0) return [];
    const t1 = (-B + Math.sqrt(det)) / (2 * A);
    const t2 = (-B - Math.sqrt(det)) / (2 * A);
    return [{ x: p1.x + t1 * dx, y: p1.y + t1 * dy }, { x: p1.x + t2 * dx, y: p1.y + t2 * dy }];
  };

  const calculateAllIntersections = useCallback(() => {
    const inters = [];
    const pts = elements.points;
    const lines = elements.lines.map(l => ({ 
      p1: pts.find(p => p.id === l.p1), 
      p2: pts.find(p => p.id === l.p2) 
    })).filter(l => l.p1 && l.p2);
    
    const circles = elements.circles.map(c => {
      const cp = pts.find(p => p.id === c.center);
      const rp = pts.find(p => p.id === c.radiusPoint);
      return (cp && rp) ? { x: cp.x, y: cp.y, r: getDist(cp, rp) } : null;
    }).filter(c => c !== null);

    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        inters.push(...getCircleCircleIntersection(circles[i], circles[j]));
      }
    }
    for (const l of lines) {
      for (const c of circles) {
        inters.push(...getLineCircleIntersection(l.p1, l.p2, c, c.r));
      }
    }
    return inters;
  }, [elements]);

  const handleMouseMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    const threshold = 15;

    const nearPoint = elements.points.find(p => getDist(p, { x: rawX, y: rawY }) < threshold);
    if (nearPoint) {
      setMousePos({ x: nearPoint.x, y: nearPoint.y, type: 'point', id: nearPoint.id });
      setHoveredPoint(nearPoint.id);
      return;
    }

    const inters = calculateAllIntersections();
    const nearInter = inters.find(p => getDist(p, { x: rawX, y: rawY }) < threshold);
    if (nearInter) {
      setMousePos({ x: nearInter.x, y: nearInter.y, type: 'intersection' });
      setHoveredPoint(null);
      return;
    }

    setMousePos({ x: rawX, y: rawY, type: 'raw' });
    setHoveredPoint(null);
  };

  const handleCanvasClick = () => {
    let currentPoints = [...elements.points];
    let targetId = mousePos.id;

    if (!targetId) {
      targetId = `P-${Date.now()}`;
      currentPoints.push({ id: targetId, x: mousePos.x, y: mousePos.y });
    }

    const snapshot = JSON.stringify(elements);

    if (tool === TOOLS.POINT) {
      setHistory([...history, snapshot]);
      setElements({ ...elements, points: currentPoints });
    } else if (tool === TOOLS.SEGMENT) {
      if (!activePointId) {
        setActivePointId(targetId);
        setElements({ ...elements, points: currentPoints });
      } else if (activePointId !== targetId) {
        setHistory([...history, snapshot]);
        setElements({
          ...elements,
          points: currentPoints,
          lines: [...elements.lines, { id: `L-${Date.now()}`, p1: activePointId, p2: targetId }]
        });
        setActivePointId(null);
      }
    } else if (tool === TOOLS.CIRCLE) {
      if (!activePointId) {
        setActivePointId(targetId);
        setElements({ ...elements, points: currentPoints });
      } else if (activePointId !== targetId) {
        setHistory([...history, snapshot]);
        setElements({
          ...elements,
          points: currentPoints,
          circles: [...elements.circles, { id: `C-${Date.now()}`, center: activePointId, radiusPoint: targetId }]
        });
        setActivePointId(null);
      }
    }
  };

  const handleClearAll = () => {
    setHistory([...history, JSON.stringify(elements)]);
    setElements(LEVELS[activeLevelIdx].initial);
    setShowConfirmClear(false);
    setActivePointId(null);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';

    elements.circles.forEach(c => {
      const cp = elements.points.find(p => p.id === c.center);
      const rp = elements.points.find(p => p.id === c.radiusPoint);
      if (!cp || !rp) return;
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, getDist(cp, rp), 0, Math.PI * 2);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    elements.lines.forEach(l => {
      const p1 = elements.points.find(p => p.id === l.p1);
      const p2 = elements.points.find(p => p.id === l.p2);
      if (!p1 || !p2) return;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    if (activePointId) {
      const start = elements.points.find(p => p.id === activePointId);
      if (start) {
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        if (tool === TOOLS.SEGMENT) ctx.lineTo(mousePos.x, mousePos.y);
        else if (tool === TOOLS.CIRCLE) {
          const r = getDist(start, mousePos);
          ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
        }
        ctx.strokeStyle = '#94a3b8';
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    elements.points.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = (hoveredPoint === p.id || activePointId === p.id) ? '#3b82f6' : '#1e293b';
      ctx.fill();
      if (p.label) {
        ctx.font = 'bold 14px Inter';
        ctx.fillText(p.label, p.x + 10, p.y - 10);
      }
    });

    if (mousePos.type === 'intersection') {
      ctx.beginPath();
      ctx.arc(mousePos.x, mousePos.y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mousePos.x - 10, mousePos.y); ctx.lineTo(mousePos.x + 10, mousePos.y);
      ctx.moveTo(mousePos.x, mousePos.y - 10); ctx.lineTo(mousePos.x, mousePos.y + 10);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(mousePos.x, mousePos.y, 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#3b82f6';
      ctx.stroke();
    }
  }, [elements, mousePos, activePointId, tool, hoveredPoint]);

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 overflow-hidden font-sans">
      <header className="bg-white border-b px-6 py-4 flex justify-between items-center shadow-sm z-20">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-lg text-white"><Target size={20}/></div>
          <h1 className="text-xl font-bold">幾何原本：互動尺規作圖</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setIsAdmin(!isAdmin)} className={`p-2 rounded-md transition-colors ${isAdmin ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}>
            <Settings size={20}/>
          </button>
        </div>
      </header>

      <main className="flex-1 flex p-6 gap-6 overflow-hidden relative">
        {/* 工具箱 */}
        <div className="w-20 flex flex-col gap-4 z-10">
          <ToolButton icon={<MousePointer2/>} label="點" active={tool === TOOLS.POINT} onClick={() => {setTool(TOOLS.POINT); setActivePointId(null);}} />
          <ToolButton icon={<Minus/>} label="線段" active={tool === TOOLS.SEGMENT} onClick={() => {setTool(TOOLS.SEGMENT); setActivePointId(null);}} />
          <ToolButton icon={<Circle/>} label="圓規" active={tool === TOOLS.CIRCLE} onClick={() => {setTool(TOOLS.CIRCLE); setActivePointId(null);}} />
          <div className="h-px bg-slate-200 my-2" />
          <ToolButton icon={<Undo2/>} label="復原" onClick={() => {
            if (history.length > 0) {
              setElements(JSON.parse(history[history.length-1]));
              setHistory(history.slice(0, -1));
            }
          }} disabled={history.length === 0} />
          <ToolButton 
            icon={<Trash2/>} 
            label="清除" 
            danger 
            onClick={() => setShowConfirmClear(true)} 
          />
        </div>

        {/* 畫布與內容 */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <div className="bg-white rounded-2xl shadow-xl border relative flex-1 flex items-center justify-center overflow-hidden">
            <canvas 
              ref={canvasRef} 
              width={800} height={600} 
              onMouseMove={handleMouseMove} 
              onClick={handleCanvasClick}
              className="cursor-crosshair bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:20px_20px]"
            />
            
            <div className="absolute top-6 left-6 max-w-xs bg-white/90 backdrop-blur-md p-5 rounded-xl border shadow-sm">
              <h3 className="font-bold text-lg mb-1">{LEVELS[activeLevelIdx].title}</h3>
              <p className="text-sm text-slate-600 mb-4">{LEVELS[activeLevelIdx].description}</p>
              <button 
                onClick={() => setFeedback({ show: true, ...LEVELS[activeLevelIdx].validate(elements) })}
                className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-bold hover:bg-blue-700 shadow-md shadow-blue-200 transition-all active:scale-95"
              >
                檢查結果
              </button>
            </div>

            {feedback.show && (
              <div className={`absolute bottom-6 left-1/2 -translate-x-1/2 px-6 py-3 rounded-full shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300 ${feedback.success ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
                {feedback.success ? <CheckCircle2 size={20}/> : <AlertCircle size={20}/>}
                <span className="font-bold">{feedback.message}</span>
                <button onClick={() => setFeedback({show: false})} className="ml-2 hover:opacity-70 text-lg">✕</button>
              </div>
            )}
          </div>
        </div>

        {/* 確認清除對話框 */}
        {showConfirmClear && (
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full animate-in zoom-in-95 duration-200">
              <div className="flex items-center gap-3 text-rose-600 mb-4">
                <div className="bg-rose-100 p-2 rounded-full"><Trash2 size={24}/></div>
                <h3 className="text-xl font-bold text-slate-900">確定要全部清除嗎？</h3>
              </div>
              <p className="text-slate-600 mb-6 leading-relaxed">這將會清除您目前所有的作圖紀錄，並回到題目的初始狀態。此操作可透過「復原」按鈕撤回一次。</p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setShowConfirmClear(false)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 font-bold hover:bg-slate-50 transition-colors"
                >
                  取消
                </button>
                <button 
                  onClick={handleClearAll}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 transition-colors"
                >
                  確定清除
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 管理員面板 */}
        {isAdmin && (
          <div className="w-80 bg-slate-900 text-slate-300 p-5 rounded-xl text-[10px] font-mono overflow-auto border-l border-slate-700">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-white font-bold uppercase tracking-widest text-xs">Elements State</h4>
              <button onClick={() => setIsAdmin(false)}><X size={14}/></button>
            </div>
            <pre className="leading-tight">{JSON.stringify(elements, null, 2)}</pre>
          </div>
        )}
      </main>
    </div>
  );
}

function ToolButton({ icon, label, active, onClick, disabled, danger }) {
  return (
    <button 
      onClick={onClick}
      disabled={disabled}
      className={`
        flex flex-col items-center justify-center w-16 h-16 rounded-xl transition-all relative
        ${disabled ? 'opacity-30 cursor-not-allowed grayscale' : 'cursor-pointer active:scale-90'}
        ${active 
          ? 'bg-blue-600 text-white shadow-lg shadow-blue-200' 
          : danger 
            ? 'bg-white text-rose-400 border border-rose-100 hover:bg-rose-50' 
            : 'bg-white text-slate-400 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-sm'}
      `}
    >
      {icon}
      <span className="text-[10px] mt-1 font-bold">{label}</span>
    </button>
  );
}