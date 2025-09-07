// src/lib/uiStore.ts
import { create } from "zustand";

type UIState = {
  linkMode: boolean;       // when true, click node A then node B to link
  linkSourceId?: string;   // first-clicked node id while in link mode
  setLinkMode: (on: boolean) => void;
  setLinkSource: (id?: string) => void;
};

export const useUIStore = create<UIState>((set) => ({
  linkMode: false,
  linkSourceId: undefined,
  setLinkMode: (on) => set({ linkMode: on, linkSourceId: undefined }),
  setLinkSource: (id) => set({ linkSourceId: id }),
}));
