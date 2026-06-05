import { create } from "zustand";

export const useStore = create((set) => ({
  selectedClient: null,

  chatMessages: [
    {
      sender: "ai",
      text: "Select a client and ask me anything about our approach.",
    },
  ],

  isChatLoading: false,

  setSelectedClient: (client) => set({ selectedClient: client }),

  // store.js

setChatMessages: (updater) =>
  set((state) => ({
    chatMessages:
      typeof updater === "function"
        ? updater(state.chatMessages)
        : updater,
  })),

  setIsChatLoading: (loading) => set({ isChatLoading: loading }),
}));

