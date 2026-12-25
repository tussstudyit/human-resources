'use client';
import { usePathname } from 'next/navigation';
import { FloatingRagChatbot } from './FloatingRagChatbot';

/** A test page must not offer an assistant that can answer the questions. */
export function ChatbotOutsideTests() {
  return usePathname() === '/bai-kiem-tra' ? null : <FloatingRagChatbot />;
}
