export interface DetectionPrediction {
  class_name: string;
  confidence: number;
  box?: number[];
}

export interface Detection {
  id: string;
  image_id: string;
  robot_id: string;
  original_url?: string;
  annotated_url?: string;
  original_data_url?: string;
  annotated_data_url?: string;
  captured_at: string;
  processed_at?: string;
  latitude?: number | null;
  longitude?: number | null;
  status: string;
  delivery_status?: string;
  predictions?: DetectionPrediction[];
  error?: string;
  source?: string;
  duration_ms?: number;
}

export interface Robot {
  robot_id: string;
  online: boolean;
  last_heartbeat?: string;
  latitude?: number;
  longitude?: number;
  uploaded_images?: number;
  pending_acks?: number;
}
