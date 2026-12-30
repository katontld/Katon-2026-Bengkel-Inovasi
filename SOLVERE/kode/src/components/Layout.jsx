import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, X, Activity, History, Sliders } from 'lucide-react';

export default function Layout({ children, userRole }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const menuItems = [
    { label: 'Dashboard', href: '/', icon: Activity },
    { label: 'History', href: '/history', icon: History },
    { label: 'Calibration', href: '/calibration', icon: Sliders },
  ];

  return (
    <div className="flex h-screen bg-bg-dark text-text-light">
      {/* Sidebar */}
      <div
        className={`fixed inset-0 bg-black/50 z-40 md:hidden ${
          sidebarOpen ? 'block' : 'hidden'
        }`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        className={`fixed left-0 top-0 h-screen w-64 bg-bg-card border-r border-gray-700 z-50 transform transition-transform md:relative md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6">
          <h1 className="text-2xl font-bold text-primary">SOLVERE</h1>
          <p className="text-gray-400 text-sm mt-1">Water Quality Monitor</p>
        </div>

        <nav className="mt-8">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.href}
                to={item.href}
                end={item.href === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 border-l-4 px-6 py-3 transition-colors ${
                    isActive
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-transparent text-gray-300 hover:bg-gray-700/50 hover:text-white'
                  }`
                }
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-6 border-t border-gray-700">
          <div className="mb-4">
            <p className="text-gray-400 text-xs">System Admin</p>
            <p className="text-text-light text-sm font-medium truncate">SOLVERE Monitoring</p>
            {userRole && (
              <span className="inline-block mt-2 px-2 py-1 bg-primary/20 text-primary text-xs rounded">
                {userRole}
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="bg-bg-card border-b border-gray-700 px-6 py-4 flex items-center justify-between">
          <button
            className="md:hidden text-gray-300 hover:text-text-light"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <div className="flex-1 md:flex-none">
            <h2 className="text-xl font-semibold text-text-light">SOLVERE Water Quality Monitoring</h2>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 overflow-auto p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
