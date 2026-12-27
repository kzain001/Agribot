export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface DetectionBox {
  class_id: number;
  class_name: string;
  confidence: number;
  confidence_percent: number;
  box: number[];
}

export interface LiveImage {
  id: string;
  image_id: string;
  robot_id: string;
  captured_at: string;
  received_at?: string;
  latitude?: number | null;
  longitude?: number | null;
  image_url?: string;
  original_data_url?: string;
  annotated_image?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error?: string;
  source?: string;
  filename?: string;
  model?: string;
  inference_ms?: number;
  image_width?: number;
  image_height?: number;
  detection_count?: number;
  detections?: DetectionBox[];
  processed_at?: string;
  receipt_status?: string;
}

export interface LiveRobot {
  robot_id: string;
  last_heartbeat?: string;
  latitude?: number | null;
  longitude?: number | null;
  firmware_version?: string;
  online?: boolean;
}

export function validLat(val: any): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= -90 && val <= 90
    ? val
    : null;
}

export function validLng(val: any): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= -180 && val <= 180
    ? val
    : null;
}

export function robotIsOnline(robot: LiveRobot, timeoutSec = 120): boolean {
  const timestamp = Date.parse(robot.last_heartbeat || '');
  return Number.isFinite(timestamp) && timestamp > 0 && Date.now() - timestamp < timeoutSec * 1000;
}

export interface DiseaseAdvice {
  condition: string;
  severity: 'healthy' | 'low' | 'medium' | 'high';
  action: string;
  treatment: string;
  prevention: string;
}

export function getAgronomicAdvice(className?: string): DiseaseAdvice {
  if (!className) {
    return {
      condition: 'No Disease Detected',
      severity: 'healthy',
      action: 'Maintain routine field monitoring.',
      treatment: 'No corrective chemical treatment is required.',
      prevention: 'Inspect soil moisture balance and keep scheduled scans.',
    };
  }

  const key = className.toLowerCase().replace(/[-_]/g, ' ');

  if (key.includes('healthy') || key === 'normal') {
    return {
      condition: 'Healthy Plant Foliage',
      severity: 'healthy',
      action: 'Maintain current irrigation and nutrition schedule.',
      treatment: 'No fungicide or corrective chemical application needed.',
      prevention: 'Maintain drip line pressure and inspect leaves bi-weekly.',
    };
  }

  if (key.includes('early blight')) {
    return {
      condition: 'Early Blight (Alternaria solani)',
      severity: 'medium',
      action: 'Prune infected lower foliage immediately and discard away from field.',
      treatment: 'Apply copper octanoate, chlorothalonil, or Bacillus subtilis bio-fungicide.',
      prevention: 'Avoid overhead watering; ensure adequate air circulation between rows.',
    };
  }

  if (key.includes('late blight')) {
    return {
      condition: 'Late Blight (Phytophthora infestans)',
      severity: 'high',
      action: 'Quarantine infected zone immediately; high contagion risk in humid weather.',
      treatment: 'Apply targeted systemic fungicides (mancozeb, dimethomorph, or cymoxanil).',
      prevention: 'Eliminate volunteer host plants; destroy cull piles; avoid night irrigation.',
    };
  }

  if (key.includes('bacterial')) {
    return {
      condition: 'Bacterial Leaf Spot',
      severity: 'high',
      action: 'Do not work in field rows while foliage is wet to avoid spreading bacteria.',
      treatment: 'Apply copper hydroxide spray mixed with mancozeb for improved efficacy.',
      prevention: 'Use pathogen-free certified seeds and maintain drip irrigation.',
    };
  }

  if (key.includes('powdery') || key.includes('mildew')) {
    return {
      condition: 'Powdery Mildew',
      severity: 'medium',
      action: 'Increase canopy aeration and prune dense interior foliage.',
      treatment: 'Spray sulfur-based fungicide, neem oil, or potassium bicarbonate solution.',
      prevention: 'Space plants appropriately and maximize sunlight penetration.',
    };
  }

  if (key.includes('leaf mold')) {
    return {
      condition: 'Leaf Mold',
      severity: 'medium',
      action: 'Reduce relative humidity below 85% in canopy or high tunnels.',
      treatment: 'Apply preventive copper fungicide to both upper and lower leaf surfaces.',
      prevention: 'Increase row spacing and maximize cross-ventilation.',
    };
  }

  if (key.includes('rust')) {
    return {
      condition: 'Fungal Rust',
      severity: 'medium',
      action: 'Remove severely rusted leaves before spore dispersion.',
      treatment: 'Apply myclobutanil or sulfur fungicide at first sign of pustules.',
      prevention: 'Clean scouting equipment between field plots; plant resistant cultivars.',
    };
  }

  if (key.includes('mite') || key.includes('spider')) {
    return {
      condition: 'Spider Mite Infestation',
      severity: 'medium',
      action: 'Isolate affected clusters; spray underside of leaves with water jet.',
      treatment: 'Apply insecticidal soap, cold-pressed neem oil, or horticultural miticide.',
      prevention: 'Keep dust levels low along field access roads.',
    };
  }

  if (key.includes('mosaic') || key.includes('curl') || key.includes('virus')) {
    return {
      condition: 'Viral Infection (Mosaic / Curl)',
      severity: 'high',
      action: 'Rogue out (uproot) severely infected plants to protect healthy rows.',
      treatment: 'No chemical cure for viruses. Control vector insects (aphids, whiteflies).',
      prevention: 'Deploy reflective silver mulches and yellow sticky traps.',
    };
  }

  return {
    condition: className,
    severity: 'medium',
    action: 'Targeted localized inspection recommended.',
    treatment: 'Apply broad-spectrum organic bio-fungicide or copper spray if symptoms advance.',
    prevention: 'Ensure proper drainage and monitor surrounding rows for symptoms.',
  };
}

export async function clearSession(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/session/clear`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}
