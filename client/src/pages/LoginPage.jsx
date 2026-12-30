import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Link, useLocation, useNavigate } from "react-router-dom";

import api from "../api/axios";
import loginScene from "./loginScene";

const styles = `
@import url("https://fonts.googleapis.com/css2?family=Sora:wght@300;500&family=Manrope:wght@400;600&display=swap");

.wsds{--bg:#e6ecf5;--ink:#0d2247;--mute:#4a5a7a;--line:#7f8cab;--accent:#0b5cad;--hi:#fff;--lo:#bcc6d8;color-scheme:light;display:grid;grid-template-columns:1.35fr 1fr;min-height:100vh;background:var(--bg);color:var(--ink);font:400 15px/1.5 Manrope,system-ui,sans-serif}
.wsds *{box-sizing:border-box;margin:0}
.wsds main{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:40px 28px}
.wsds form{width:100%;max-width:380px;padding:36px 30px;border-radius:28px;box-shadow:12px 12px 28px var(--lo),-12px -12px 28px var(--hi)}
.wsds h1{font:500 1.7rem/normal Sora,sans-serif;letter-spacing:-.02em;color:var(--accent)}
.wsds h1::after{content:"";display:block;width:56px;height:4px;margin-top:8px;border-radius:2px;background:#f7901e}
.wsds p{color:var(--mute)}
.wsds h1+p{margin:6px 0 32px}
.wsds label{display:block;font-weight:600;font-size:13px}
.wsds .field{position:relative;margin-bottom:22px}
.wsds .input{display:block;width:100%;margin-top:8px;background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:inset 4px 4px 9px var(--lo),inset -4px -4px 9px var(--hi);color:var(--ink);font:inherit;font-size:16px;padding:12px 16px}
.wsds .input:focus{outline:2px solid #e87500;outline-offset:2px}
.wsds .input.pw{padding-right:68px}
.wsds .link{background:none;border:0;color:var(--accent);padding:4px;font:600 14px Manrope,sans-serif;cursor:pointer;text-decoration:none}
.wsds .show{position:absolute;right:10px;bottom:9px}
.wsds .row{display:flex;justify-content:space-between;align-items:center;margin-bottom:28px;font-size:14px}
.wsds .row label{display:flex;gap:8px;align-items:center;font-weight:400}
.wsds input[type=checkbox]{accent-color:#f7901e}
.wsds .go{width:100%;background:#f7901e;color:#0d2247;border:0;border-radius:14px;padding:14px;font:600 14px Manrope,sans-serif;cursor:pointer;box-shadow:6px 6px 14px var(--lo),-6px -6px 14px var(--hi)}
.wsds .go:active{box-shadow:inset 3px 3px 8px rgba(0,0,0,.35)}
.wsds .go:disabled{opacity:.6;cursor:not-allowed}
.wsds button:focus-visible,.wsds a:focus-visible,.wsds input[type=checkbox]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.wsds .spacer{height:58px}
.wsds .copyright{margin-top:28px;font-size:12px;text-align:center}
.wsds .art{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:80px 0 32px;background:linear-gradient(135deg,#264e9f,#47a6c9);color:#fff;overflow:hidden}
.wsds .scene{width:100%;max-width:1100px;transition:transform .3s ease-out}
.wsds .scene svg{display:block;width:100%;height:auto}
.wsds .brand{position:absolute;left:32px;top:24px;font:500 1.2rem/normal Sora,sans-serif;border-bottom:4px solid #f7901e;padding-bottom:4px}
.wsds h2{font:500 clamp(1.1rem,1.8vw,1.5rem)/1.3 Sora,sans-serif;text-align:center;padding:14px 24px 0;border-top:3px solid #f7901e}
.wsds .lamp{animation:lamp 5s ease-in-out infinite}
.wsds .steam{opacity:0;animation:steam 2.8s ease-out infinite}
.wsds .dust{animation:dust 9s ease-in-out infinite}
.wsds .sheen{animation:sheen 4s ease-in-out infinite}
@keyframes lamp{50%{opacity:.65}}
@keyframes steam{from{opacity:0;transform:translateY(6px)}40%{opacity:.8}to{opacity:0;transform:translateY(-18px)}}
@keyframes dust{0%,100%{opacity:0}50%{opacity:.8;transform:translate(10px,-20px)}}
@keyframes sheen{40%,100%{transform:translateX(190px)}}
.wsds .who{animation:3.6s ease-in-out infinite}
.wsds .w1{animation-name:sway}.wsds .w2{animation-name:nod;animation-delay:-1s}.wsds .m1{animation-name:talk;animation-delay:-.5s}.wsds .m2{animation-name:lean;animation-delay:-2s}
@keyframes sway{50%{transform:rotate(2deg)}}
@keyframes nod{50%{transform:rotate(-1.8deg)}}
@keyframes talk{30%{transform:rotate(1.8deg)}65%{transform:rotate(-1deg)}}
@keyframes lean{50%{transform:rotate(-1.8deg) translateY(-1px)}}
.wsds .bar{transform-box:fill-box;transform-origin:bottom;animation:grow 4s ease-in-out infinite backwards}
@keyframes grow{0%{transform:scaleY(.08)}30%,85%{transform:scaleY(1)}100%{transform:scaleY(.08)}}
.wsds .who{animation-duration:6s}
.wsds .head{animation:head 7s ease-in-out infinite}.wsds .arm{animation:arm 5s ease-in-out infinite}
.wsds .head-w2,.wsds .arm-m2{animation-delay:-2s}.wsds .head-m1,.wsds .arm-w2{animation-delay:-3.5s}.wsds .head-m2,.wsds .arm-w1{animation-delay:-1s}
@keyframes head{0%,100%{transform:none}20%,32%{transform:rotate(5deg)}45%{transform:rotate(-1deg)}52%{transform:rotate(3deg)}70%,82%{transform:rotate(-4deg)}}
@keyframes arm{0%,100%{transform:none}22%{transform:rotate(-7deg)}34%{transform:rotate(3deg)}46%{transform:rotate(-5deg)}65%,80%{transform:none}}
.wsds .leaf{animation:leaf 4.5s ease-in-out infinite}
@keyframes leaf{0%,100%{transform:rotate(-4deg)}45%{transform:rotate(6deg)}70%{transform:rotate(1deg)}}
@media (max-width:760px), (max-width:950px) and (max-height:500px){
  .wsds{grid-template-columns:1fr;min-height:100dvh}
  .wsds .art{display:none}
  .wsds main{padding:28px 20px}
  .wsds form{padding:30px 22px}
  .wsds .spacer{display:none}
  .wsds .row{flex-wrap:wrap;gap:8px}
}
@media (prefers-reduced-motion:reduce){.wsds .scene *{animation:none!important}}
`;

const sceneMarkup = { __html: loginScene };

const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const sceneRef = useRef(null);

  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const registrationMessage = location.state?.message || "";

  // Registration success message
  useEffect(() => {
    if (registrationMessage) {
      toast.success(registrationMessage, {
        autoClose: 3000,
      });

      navigate(location.pathname, {
        replace: true,
        state: {
          email: location.state?.email || "",
        },
      });
    }
  }, [registrationMessage, navigate, location.pathname, location.state]);

  // Common Login
  
const handleSubmit = async (e) => {
  e.preventDefault();

  if (!email.trim() || !password) {
    toast.error("Please enter your email and password.");
    return;
  }

  if (loading) return;

  setLoading(true);

  const toastId = toast.loading("Signing in...");

  try {
    // Common Authentication API
    const response = await api.post("/auth/login", {
      email: email.trim().toLowerCase(),
      password,
    });

    const result = response.data;

    if (!result.success) {
      throw new Error(result.message || "Login failed.");
    }

    // =========================================
    // SUPER ADMIN LOGIN (EXISTING FUNCTIONALITY)
    // =========================================
    if (result.accountType === "superadmin") {
      if (!result.superAdmin?._id) {
        throw new Error("Super Admin information is missing.");
      }

      toast.update(toastId, {
        render: "Super Admin login successful.",
        type: "success",
        isLoading: false,
        autoClose: 2000,
      });

      navigate("/super-admin/dashboard", {
        replace: true,
        state: {
          superAdmin: result.superAdmin,
        },
      });

      return;
    }

    // =========================================
    // COMPANY ADMIN LOGIN
    // =========================================
    if (result.accountType === "admin") {
      const admin = result.admin;

      if (!admin?._id || !admin?.companyId) {
        throw new Error("Company Admin information is missing.");
      }

      const companyId =
        typeof admin.companyId === "object"
          ? admin.companyId._id
          : admin.companyId;

      if (!companyId) {
        throw new Error("Invalid company information.");
      }

      toast.update(toastId, {
        render: "Company Admin login successful.",
        type: "success",
        isLoading: false,
        autoClose: 2000,
      });

      navigate(`/company/${companyId}/dashboard`, {
        replace: true,
        state: {
          admin,
        },
      });

      return;
    }

    // =========================================
    // EMPLOYEE LOGIN (EXISTING FUNCTIONALITY)
    // =========================================
    if (result.accountType === "employee") {
      const employee = result.employee;

      if (!employee?._id) {
        throw new Error("Employee information is missing.");
      }

      if (!employee.companyId) {
        throw new Error(
          "Employee login succeeded, but company information is missing."
        );
      }

      const companyId =
        typeof employee.companyId === "object"
          ? employee.companyId._id
          : employee.companyId;

      if (!companyId) {
        throw new Error("Invalid employee company information.");
      }

      toast.update(toastId, {
        render: "Employee login successful.",
        type: "success",
        isLoading: false,
        autoClose: 2000,
      });

      navigate(`/employee/${employee._id}/dashboard`, {
        replace: true,
        state: {
          employee,
        },
      });

      return;
    }

    // Unknown account type
    throw new Error("Invalid account type received from server.");
  } catch (err) {
    toast.update(toastId, {
      render:
        err.response?.data?.message ||
        err.message ||
        "Unable to connect to the server.",
      type: "error",
      isLoading: false,
      autoClose: 4000,
    });
  } finally {
    setLoading(false);
  }
};


  // Illustration mouse tilt effect
  const handlePointerMove = (e) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const r = e.currentTarget.getBoundingClientRect();
    const a = (e.clientX - r.left) / r.width - 0.5;
    const b = (e.clientY - r.top) / r.height - 0.5;

    sceneRef.current.style.transform = `perspective(900px) rotateY(${a * 5}deg) rotateX(${-b * 4}deg) scale(1.02)`;
  };

  const handlePointerLeave = () => {
    sceneRef.current.style.transform = "";
  };

  return (
    <div className="wsds">
      <style>{styles}</style>

      {/* LEFT ILLUSTRATION PANEL */}
      <section
        className="art"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <div className="brand">FusionMs</div>
        <div
          ref={sceneRef}
          className="scene"
          dangerouslySetInnerHTML={sceneMarkup}
        />
        <h2>Manage your Team through your All-in-One Solution</h2>
      </section>

      {/* RIGHT FORM PANEL */}
      <main>
        <form onSubmit={handleSubmit}>
          <h1>Welcome Team</h1>
          <p>Sign in to your company workspace.</p>

          <div className="field">
            <label htmlFor="loginEmail">Work Email</label>
            <input
              id="loginEmail"
              type="email"
              value={email}
              onKeyDown={(e) => {
                if (e.key === " ") {
                  e.preventDefault();
                }
              }}
              onChange={(e) => {
                setEmail(e.target.value.replace(/\s/g, ""));
              }}
              placeholder="you@company.com"
              autoComplete="email"
              required
              className="input"
            />
          </div>

          <div className="field">
            <label htmlFor="loginPassword">Password</label>
            <input
              id="loginPassword"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
              placeholder="Your Password Please!"
              autoComplete="current-password"
              required
              className="input pw"
            />
            <button
              type="button"
              className="link show"
              onClick={() => {
                setShowPassword((prev) => !prev);
              }}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <div className="row">
            <label>
              <input type="checkbox" /> Keep me signed in
            </label>
            <Link
              to="/forgot-password"
              state={{
                email: email.trim().toLowerCase(),
              }}
              className="link"
            >
              Forgot password?
            </Link>
          </div>

          <button type="submit" disabled={loading} className="go">
            {loading ? "Signing In..." : "Sign in"}
          </button>

          <div className="spacer" />
        </form>

        <p className="copyright">
          Copyright © Work Science Digital Solution Pvt. Ltd. 2027
        </p>
      </main>
    </div>
  );
};

export default LoginPage;