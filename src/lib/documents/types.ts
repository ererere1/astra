export type TicketInput = {
  ticket_number: string;
  document_type: string;
  requester: string | null;
  document_date: string;
  from_code: string | null;
  from_name: string | null;
  to_code: string | null;
  to_name: string | null;
  location: string | null;
  notes: string | null;
};

export type DocumentAsset = {
  tag_id: string;
  asset_number: string | null;
  full_serial_number: string | null;
  serial_number: string | null;
  asset_description: string | null;
  email: string | null;
  user_name: string | null;
  category_device: string | null;
  completeness: string | null;
  warranty_end: string | null;
  hostname?: string | null;
  room?: string | null;
};

export type RenderSlot = {
  slot_key: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  required: boolean;
  filePath: string | null;
  naturalW?: number | null;
  naturalH?: number | null;
};
