"use client";

import { Component, type ReactNode } from "react";
import GymLayoutStill from "./GymLayoutStill";

// Error boundary scoped to the gym view. The dynamic() loading
// component only covers a PENDING chunk; if the GymModel3D chunk
// itself fails to load, React.lazy throws during render, and without
// a boundary that error would propagate and the still would never
// render. This boundary catches render-time throws from the lazy
// component and renders the same still-view block used for the
// loading state instead. Errors are still logged to the console.
export default class GymModelBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div>
          <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[520px] overflow-hidden rounded-2xl bg-[#F7F9FC]">
            <GymLayoutStill />
          </div>
          <p className="text-gray-dark text-[15px] leading-relaxed mt-4 text-center">
            A still view of the gym layout — the zones and equipment are
            listed beside it. Sample layout — a real partner page is
            built from the property&apos;s laser-measured floor map, and
            shows a 3D view only where one was captured for it.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
