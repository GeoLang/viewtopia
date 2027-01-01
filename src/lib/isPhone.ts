const PHONE_SCREEN_PIXELS = 600;

export const isPhone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < PHONE_SCREEN_PIXELS;
