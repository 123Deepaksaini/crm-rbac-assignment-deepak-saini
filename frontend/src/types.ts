export type LeadVisibility = "ASSIGNED" | "TEAM" | "ALL";
export type LeadStatus = "NEW" | "CONTACTED" | "QUALIFIED" | "LOST";

export interface TemplatePermissions {
  leads: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    export: boolean;
  };
  leadVisibility: LeadVisibility;
  fields?: {
    email: boolean;
    phone: boolean;
  };
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  isOwner: boolean;
  organisation: string;
  template: string;
  permissions: TemplatePermissions;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  isOwner: boolean;
  template: {
    id: string;
    name: string;
  } | null;
}

export interface PermissionTemplate {
  id: string;
  name: string;
  permissions: TemplatePermissions;
  _count?: {
    users: number;
  };
}

export interface Lead {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  status: LeadStatus;
  notes?: string | null;
  assignedToId?: string | null;
  assignedTo?: {
    id: string;
    name: string;
  } | null;
}

export interface LeadFormState {
  name: string;
  email: string;
  phone: string;
  company: string;
  status: LeadStatus;
  notes: string;
  assignedToId: string;
}
