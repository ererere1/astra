export type NetflowConnectionStatus = "connected" | "disconnected" | "login_required" | "checking" | "error";

export type NetflowStatus = {
  ok: boolean;
  status: NetflowConnectionStatus;
  baseUrl: string;
  reachable: boolean;
  httpStatus?: number | null;
  message: string;
  checkedAt: string;
};

export type NetflowIpGroup = {
  id: string;
  name: string;
  speedIn?: string | null;
  speedOut?: string | null;
  raw?: Record<string, unknown>;
};

export type NetflowIpGroupList = {
  items: NetflowIpGroup[];
  total: number;
  query: string;
  source: "live" | "live_bridge";
  fetchedAt: string;
};

export type NetflowResolveIpRow = {
  name: string;
  traffic?: string | null;
  trafficPercent?: string | null;
  raw?: Record<string, unknown>;
};

export type NetflowResolveIpResult = {
  groupId: string;
  groupName: string;
  tab: string;
  view: string;
  items: NetflowResolveIpRow[];
  total: number;
  source: "live" | "live_bridge";
  fetchedAt: string;
};
