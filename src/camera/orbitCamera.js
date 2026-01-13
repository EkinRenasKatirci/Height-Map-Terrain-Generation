export class OrbitCamera {
  constructor() {
    this.yaw = 0.9;
    this.pitch = 0.7;
    this.distance = 120.0;

    this.target = [0, 0, 0];
    this.minDist = 10.0;
    this.maxDist = 500.0;

    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
  }

  attach(canvas) {
    canvas.addEventListener("mousedown", (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener("mouseup", () => (this.dragging = false));
    window.addEventListener("mousemove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      this.yaw += dx * 0.005;
      this.pitch += dy * 0.005;
      const limit = 1.45;
      this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const s = Math.exp(e.deltaY * 0.001);
      this.distance = this.distance * s;
      this.distance = Math.max(this.minDist, Math.min(this.maxDist, this.distance));
    }, { passive: false });
  }

  getViewMatrix() {
    // Uses glMatrix from CDN
    const { mat4, vec3 } = glMatrix;

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);

    const eye = vec3.fromValues(
      this.target[0] + this.distance * cp * cy,
      this.target[1] + this.distance * sp,
      this.target[2] + this.distance * cp * sy
    );

    const up = vec3.fromValues(0, 1, 0);
    const view = mat4.create();
    mat4.lookAt(view, eye, this.target, up);
    return view;
  }
}