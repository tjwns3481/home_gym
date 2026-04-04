export interface Equipment {
  id: string;
  name: string;
  category: string;
  weight_kg: number;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateEquipment {
  name: string;
  category: string;
  weight_kg: number;
  description?: string | null;
}

export interface UpdateEquipment {
  name?: string;
  category?: string;
  weight_kg?: number;
  description?: string | null;
}

export interface EquipmentPlate {
  id: string;
  equipment_id: string;
  weight_kg: number;
  color: string;
  quantity: number;
  created_at: string;
}

export interface CreateEquipmentPlate {
  equipment_id: string;
  weight_kg: number;
  color: string;
  quantity: number;
}
