# SOLVERE - Water Quality Monitoring System

Real-time water quality monitoring dashboard for laundry wastewater treatment systems. Built with React, Vite, and modern web technologies.

## Quick Start

```bash
# Install dependencies
npm install

# Setup environment
cp .env.example .env.local
# Edit .env.local with your Supabase and HiveMQ credentials

# Start development server
npm run dev
```

Visit `http://localhost:5173` and login with:
- Developer: `admin@contoh.id`
- Client: `client@contoh.id`

## Key Features

### Dashboard
- Real-time sensor monitoring with MQTT
- Live charts showing 50-point data trends
- Sensor reading cards with status indicators
- Recent readings table with auto-refresh
- Device status and WiFi signal display

### Historical Reports
- Date range filtering
- Multiple report types (raw, hourly, daily, monthly)
- Export to CSV
- Trend analysis with charts

### Sensor Calibration (Developer Only)
- Multi-point calibration for pH, TDS, Turbidity
- Real-time reading from ESP32
- Automatic slope calculation
- Persistent storage in Supabase

### System Settings (Developer Only)
- Configurable alert thresholds
- Device name and interval settings
- Alert email configuration

## Tech Stack

- **Frontend**: React 18 + Vite
- **Styling**: Tailwind CSS
- **Charts**: Recharts
- **Real-time**: MQTT.js over WebSocket
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth
- **Icons**: Lucide React

## Setup Instructions

1. **Supabase Setup**:
   - Create project at supabase.com
   - Run `supabase_schema.sql` in SQL Editor
   - Create auth users (admin and client)
   - Copy Project URL and Anon Key

2. **HiveMQ Setup**:
   - Create cluster at hivemq.com
   - Create credentials (username: solvere)
   - Copy broker address and credentials

3. **Environment Setup**:
   - Copy `.env.example` to `.env.local`
   - Fill in all Supabase and HiveMQ values

4. **Run Application**:
   - `npm install`
   - `npm run dev`

See [SETUP_GUIDE.md](./SETUP_GUIDE.md) for detailed instructions.

## Project Structure

```
src/
├── components/        # Reusable UI components
├── pages/            # Page components (Dashboard, History, etc.)
├── lib/              # Utilities (Supabase, MQTT clients)
├── App.jsx           # Main app with routing
└── index.css         # Global Tailwind styles
```

## Database Schema

Run `supabase_schema.sql` in Supabase SQL Editor. Creates:
- **readings**: Sensor data with status
- **calibration**: Sensor calibration points
- **settings**: System configuration
- **alert_log**: Alert history
- **profiles**: User roles

RPC functions for hourly, daily, monthly reports.

## MQTT Topics

- `solvere/data` ← ESP32 publishes sensor readings
- `solvere/status` ← ESP32 publishes device status
- `solvere/calibration/request` → Website requests reading
- `solvere/calibration/response` ← ESP32 returns voltage

## Authentication

- **Developer**: Full access (admin@contoh.id)
- **Client**: Read-only (client@contoh.id)

Roles enforced via Row Level Security policies.

## Deployment

### Development
```bash
npm run dev      # Start dev server
npm run build    # Build for production
npm run preview  # Preview build locally
```

### Production (Vercel)
1. Push to GitHub
2. Import in Vercel
3. Set environment variables
4. Deploy

## Troubleshooting

**MQTT Not Connecting?**
- Check HiveMQ cluster is active
- Verify credentials in .env.local
- App falls back to Supabase real-time if MQTT fails

**No Data Showing?**
- Ensure ESP32 is publishing to `solvere/data`
- Check Supabase readings table has data
- Verify Row Level Security policies

**Login Issues?**
- Confirm users exist in Supabase Auth
- Check email/password
- Clear browser cache

## Environment Variables

```
VITE_SUPABASE_URL=DIHAPUS
VITE_SUPABASE_ANON_KEY=DIHAPUS
VITE_HIVEMQ_BROKER=DIHAPUS
VITE_HIVEMQ_USERNAME=DIHAPUS
VITE_HIVEMQ_PASSWORD=DIHAPUS
VITE_HIVEMQ_PORT=DIHAPUS
```

## Color Palette

- Primary: #0EA5E9 (Sky Blue)
- Secondary: #10B981 (Emerald)
- Warning: #F59E0B (Amber)
- Danger: #EF4444 (Red)
- Background: #0F172A (Dark Navy)
- Card: #1E293B (Dark Blue-Gray)

## Support & Resources

- [Supabase Documentation](https://supabase.com/docs)
- [HiveMQ Cloud Documentation](https://www.hivemq.com/docs/cloud/)
- [React Documentation](https://react.dev)
- [Tailwind CSS](https://tailwindcss.com)

---

**SOLVERE Water Quality Monitoring System**
*Real-time monitoring for better water management*
