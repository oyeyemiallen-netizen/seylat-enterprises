import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Smartphone, Monitor, Wifi, Battery } from 'lucide-react';

interface DeviceFrameWrapperProps {
  children: React.ReactNode;
}

export const DeviceFrameWrapper: React.FC<DeviceFrameWrapperProps> = ({ children }) => {
  const { viewMode, setViewMode, deviceType, setDeviceType } = useApp();
  const [currentTime, setCurrentTime] = useState('9:41');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-slate-100/80 flex flex-col">
      {/* Top Simulator Control Bar (visible on md+ screens) */}
      <div className="hidden md:flex items-center justify-between px-6 py-2.5 bg-slate-900 text-slate-300 text-xs border-b border-slate-800">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-white tracking-wide">
            DropCraft Mobile Experience
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            Previewing mobile seller & delivery storefront
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700/60">
            <button
              onClick={() => setViewMode('mobile-frame')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md transition-all ${
                viewMode === 'mobile-frame'
                  ? 'bg-emerald-500/20 text-emerald-300 font-medium'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile App Frame</span>
            </button>
            <button
              onClick={() => setViewMode('responsive')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md transition-all ${
                viewMode === 'responsive'
                  ? 'bg-emerald-500/20 text-emerald-300 font-medium'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Full Viewport</span>
            </button>
          </div>

          {/* Device Type Toggle (when frame is active) */}
          {viewMode === 'mobile-frame' && (
            <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700/60">
              <button
                onClick={() => setDeviceType('iphone')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                  deviceType === 'iphone'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                iOS Frame
              </button>
              <button
                onClick={() => setDeviceType('android')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                  deviceType === 'android'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Android
              </button>
            </div>
          )}

        </div>
      </div>

      {/* Main Content Render */}
      {viewMode === 'mobile-frame' ? (
        <div className="flex-1 flex items-center justify-center p-4 md:py-8 overflow-y-auto">
          {/* Phone Mockup Frame */}
          <div
            className={`relative bg-slate-950 shadow-2xl transition-all duration-300 flex flex-col ${
              deviceType === 'iphone'
                ? 'rounded-[50px] p-[12px] border-[5px] border-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)]'
                : 'rounded-[38px] p-[10px] border-[4px] border-slate-700 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.35)]'
            } w-full max-w-[420px] h-[870px] max-h-[calc(100vh-5rem)]`}
          >
            {/* Phone Screen Container */}
            <div className="relative flex-1 bg-white rounded-[38px] overflow-hidden flex flex-col">
              {/* Mobile Phone Status Bar */}
              <div className="shrink-0 h-10 px-6 pt-2 flex items-center justify-between text-xs font-semibold text-slate-800 select-none z-40 bg-white/95">
                <span>{currentTime}</span>

                {/* Dynamic Island / Camera punch-hole */}
                {deviceType === 'iphone' ? (
                  <div className="w-24 h-5 bg-black rounded-full mx-auto" />
                ) : (
                  <div className="w-3.5 h-3.5 bg-black rounded-full mx-auto" />
                )}

                <div className="flex items-center gap-1.5 text-slate-700">
                  <Wifi className="w-3.5 h-3.5" />
                  <Battery className="w-4 h-4" />
                </div>
              </div>

              {/* Scrollable Screen Content */}
              <div id="app-scroll-container" className="flex-1 overflow-y-auto relative no-scrollbar">
                {children}
              </div>

              {/* Bottom Home Indicator */}
              <div className="absolute bottom-1 left-1/2 -translate-x-1/2 w-32 h-1 bg-slate-400/80 rounded-full pointer-events-none z-50" />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col">
          {children}
        </div>
      )}
    </div>
  );
};
