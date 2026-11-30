import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@core/context/AuthContext';
import { useSettings } from '@core/context/SettingsContext';
import { UserRole } from '@core/constants/roles';
import {
    Mail,
    Lock,
    User,
    ShieldCheck,
    ArrowRight,
    Eye,
    EyeOff,
    Smartphone
} from 'lucide-react';
import { toast } from 'sonner';
import Lottie from 'lottie-react';
import backendAnimation from '../../../assets/Backend Icon.json';
import { adminApi } from '../services/adminApi';

const AdminAuth = () => {
    const [isLogin, setIsLogin] = useState(true);
    const [isLoading, setIsLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const { login } = useAuth();
    const { settings } = useSettings();
    const navigate = useNavigate();
    const appName = settings?.appName || 'App';
    const logoUrl = settings?.logoUrl || '';

    const [formData, setFormData] = useState({
        email: '',
        password: '',
        name: '',
        adminCode: '',
        phone: ''
    });

    // 2FA: null (not in 2FA yet) | 'collect-phone' (first-time setup,
    // admin has no phone on file) | 'otp' (OTP sent, awaiting code)
    const [twoFactorStage, setTwoFactorStage] = useState(null);
    const [pendingToken, setPendingToken] = useState('');
    const [maskedPhone, setMaskedPhone] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [otpPhone, setOtpPhone] = useState('');

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
    };

    const finishLoginWithPayload = (result) => {
        const { token, admin } = result;
        const authData = { ...admin, token, role: 'admin' };
        login(authData);
        toast.success('Welcome back, Administrator.');
        navigate('/admin');
    };

    const resetTwoFactor = () => {
        setTwoFactorStage(null);
        setPendingToken('');
        setMaskedPhone('');
        setOtpCode('');
        setOtpPhone('');
    };

    const handleSendPhoneForTwoFactor = async (e) => {
        e.preventDefault();
        if (!otpPhone.trim()) {
            toast.error('Please enter your phone number');
            return;
        }
        setIsLoading(true);
        try {
            const response = await adminApi.sendTwoFactorOtp({ pendingToken, phone: otpPhone.trim() });
            const result = response.data.result;
            setMaskedPhone(result.maskedPhone || '');
            if (result.mockOtp) {
                toast.info(`Dev mode OTP: ${result.mockOtp}`);
            }
            setTwoFactorStage('otp');
            toast.success('OTP sent to your phone');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to send OTP');
        } finally {
            setIsLoading(false);
        }
    };

    const handleResendOtp = async () => {
        setIsLoading(true);
        try {
            const response = await adminApi.sendTwoFactorOtp({ pendingToken, phone: otpPhone || undefined });
            const result = response.data.result;
            if (result.mockOtp) {
                toast.info(`Dev mode OTP: ${result.mockOtp}`);
            }
            toast.success('OTP resent');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to resend OTP');
        } finally {
            setIsLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        if (!otpCode.trim()) {
            toast.error('Please enter the OTP sent to your phone');
            return;
        }
        setIsLoading(true);
        try {
            const response = await adminApi.verifyTwoFactorOtp({
                pendingToken,
                otp: otpCode.trim(),
                phone: otpPhone || undefined,
            });
            finishLoginWithPayload(response.data.result);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Invalid OTP');
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);

        // Debug logging (never log credentials)
        console.log('=== FRONTEND LOGIN ATTEMPT ===');
        console.log('Email:', formData.email);
        console.log('Password Length:', formData.password?.length);
        console.log('Is Login:', isLogin);
        console.log('==============================');

        // Only validate password complexity for signup, not login
        if (!isLogin) {
            const pwd = (formData.password || '').trim();
            if (pwd.length < 10) {
                toast.error('Password must be at least 10 characters long.');
                setIsLoading(false);
                return;
            }
            if (!/[a-z]/.test(pwd)) {
                toast.error('Password must contain at least one lowercase letter.');
                setIsLoading(false);
                return;
            }
            if (!/[A-Z]/.test(pwd)) {
                toast.error('Password must contain at least one uppercase letter.');
                setIsLoading(false);
                return;
            }
            if (!/[0-9]/.test(pwd)) {
                toast.error('Password must contain at least one number.');
                setIsLoading(false);
                return;
            }
        }

        try {
            console.log('Sending request to API...');
            const response = isLogin
                ? await adminApi.login({ email: formData.email, password: formData.password })
                : await adminApi.signup({ name: formData.name, email: formData.email, password: formData.password });

            console.log('API Response:', response);

            const result = response.data.result;

            if (isLogin && result.twoFactorRequired) {
                setPendingToken(result.pendingToken);
                if (result.phoneOnFile) {
                    if (result.mockOtp) {
                        toast.info(`Dev mode OTP: ${result.mockOtp}`);
                    }
                    setMaskedPhone(result.maskedPhone || '');
                    setTwoFactorStage('otp');
                    toast.success('OTP sent to your registered phone');
                } else {
                    setTwoFactorStage('collect-phone');
                }
                setIsLoading(false);
                return;
            }

            if (isLogin) {
                finishLoginWithPayload(result);
            } else {
                const { token, admin } = result;
                login({ ...admin, token, role: 'admin' });
                toast.success('Administrator Account Created.');
                navigate('/admin');
            }
        } catch (error) {
            console.error('Login error:', error);
            console.error('Error response:', error.response?.data);
            toast.error(error.response?.data?.message || 'Authentication failed');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#f3f6ff] p-6 font-['Outfit',_sans-serif]">
            {/* Background Decorations */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-[-20%] left-[-10%] w-[800px] h-[800px] bg-brand-50 opacity-40 rounded-full blur-[120px]"></div>
                <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] bg-white opacity-60 rounded-full blur-[100px]"></div>
            </div>

            <motion.div
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, type: "spring", bounce: 0.3 }}
                className="relative w-full max-w-[1050px] min-h-[650px] bg-white rounded-[50px] shadow-[0_40px_120px_rgba(0,0,0,0.06)] overflow-hidden flex flex-col md:flex-row border border-white"
            >
                {/* Left Side: Form */}
                <div className="w-full md:w-[45%] p-12 md:p-20 flex flex-col justify-center relative z-10 bg-white">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={isLogin ? 'login' : 'signup'}
                            initial={{ x: -30, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: 30, opacity: 0 }}
                            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                            className="space-y-10"
                        >
                            <div className="space-y-3">
                                <motion.h1
                                    className="text-5xl font-black text-brand-900 tracking-tight"
                                    layoutId="auth-title"
                                >
                                    {twoFactorStage ? 'Verify It\'s You' : (isLogin ? 'Login' : 'Sign Up')}
                                </motion.h1>
                                <p className="text-gray-400 font-medium text-base">
                                    {twoFactorStage === 'collect-phone'
                                        ? 'First-time login — add a phone number to secure your account with OTP verification.'
                                        : twoFactorStage === 'otp'
                                            ? `Enter the code we sent to ${maskedPhone || 'your phone'}.`
                                            : (isLogin
                                                ? `Welcome to ${appName} Admin Platform`
                                                : 'Start managing your platform today')}
                                </p>
                            </div>

                            {twoFactorStage === 'collect-phone' && (
                                <form onSubmit={handleSendPhoneForTwoFactor} className="space-y-5">
                                    <div className="group relative">
                                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-brand-600 transition-colors">
                                            <Smartphone size={20} />
                                        </div>
                                        <input
                                            type="tel"
                                            required
                                            value={otpPhone}
                                            onChange={(e) => setOtpPhone(e.target.value)}
                                            placeholder="10-digit mobile number"
                                            className="w-full pl-14 pr-5 py-5 bg-[#f8f9ff] border-2 border-transparent rounded-[24px] text-sm font-bold text-gray-700 outline-none focus:bg-white focus:border-brand-100 focus:ring-8 focus:ring-brand-50/50 transition-all placeholder:text-gray-300"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={isLoading}
                                        className="w-full bg-black text-primary-foreground rounded-[24px] py-5 text-base font-black shadow-2xl shadow-brand-200 hover:bg-brand-700 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-3"
                                    >
                                        <span>{isLoading ? 'Sending…' : 'Send OTP'}</span>
                                        {!isLoading && <ArrowRight size={20} />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={resetTwoFactor}
                                        className="w-full text-center text-xs font-bold text-gray-400 hover:text-brand-600 transition-colors"
                                    >
                                        Back to login
                                    </button>
                                </form>
                            )}

                            {twoFactorStage === 'otp' && (
                                <form onSubmit={handleVerifyOtp} className="space-y-5">
                                    <div className="group relative">
                                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-brand-600 transition-colors">
                                            <ShieldCheck size={20} />
                                        </div>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            required
                                            value={otpCode}
                                            onChange={(e) => setOtpCode(e.target.value)}
                                            placeholder="Enter OTP"
                                            className="w-full pl-14 pr-5 py-5 bg-[#f8f9ff] border-2 border-transparent rounded-[24px] text-sm font-bold text-gray-700 outline-none focus:bg-white focus:border-brand-100 focus:ring-8 focus:ring-brand-50/50 transition-all placeholder:text-gray-300 tracking-[6px]"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={isLoading}
                                        className="w-full bg-black text-primary-foreground rounded-[24px] py-5 text-base font-black shadow-2xl shadow-brand-200 hover:bg-brand-700 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-3"
                                    >
                                        <span>{isLoading ? 'Verifying…' : 'Verify & Login'}</span>
                                        {!isLoading && <ArrowRight size={20} />}
                                    </button>
                                    <div className="flex items-center justify-between">
                                        <button
                                            type="button"
                                            onClick={handleResendOtp}
                                            disabled={isLoading}
                                            className="text-xs font-bold text-gray-400 hover:text-brand-600 transition-colors"
                                        >
                                            Resend OTP
                                        </button>
                                        <button
                                            type="button"
                                            onClick={resetTwoFactor}
                                            className="text-xs font-bold text-gray-400 hover:text-brand-600 transition-colors"
                                        >
                                            Back to login
                                        </button>
                                    </div>
                                </form>
                            )}

                            {!twoFactorStage && (
                            <form onSubmit={handleSubmit} className="space-y-5">
                                <AnimatePresence mode="popLayout">
                                    {!isLogin && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0, y: -10 }}
                                            animate={{ height: 'auto', opacity: 1, y: 0 }}
                                            exit={{ height: 0, opacity: 0, y: -10 }}
                                            className="group relative"
                                        >
                                            <div className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-brand-600 transition-colors">
                                                <User size={20} />
                                            </div>
                                            <input
                                                type="text"
                                                name="name"
                                                required
                                                value={formData.name}
                                                onChange={handleChange}
                                                placeholder="Full Name"
                                                className="w-full pl-14 pr-5 py-5 bg-[#f8f9ff] border-2 border-transparent rounded-[24px] text-sm font-bold text-gray-700 outline-none focus:bg-white focus:border-brand-100 focus:ring-8 focus:ring-brand-50/50 transition-all placeholder:text-gray-300"
                                            />
                                        </motion.div>
                                    )}
                                </AnimatePresence>

                                <div className="group relative">
                                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-brand-600 transition-colors">
                                        <Mail size={20} />
                                    </div>
                                    <input
                                        type="email"
                                        name="email"
                                        required
                                        value={formData.email}
                                        onChange={handleChange}
                                        placeholder="Username or email"
                                        className="w-full pl-14 pr-5 py-5 bg-[#f8f9ff] border-2 border-transparent rounded-[24px] text-sm font-bold text-gray-700 outline-none focus:bg-white focus:border-brand-100 focus:ring-8 focus:ring-brand-50/50 transition-all placeholder:text-gray-300"
                                    />
                                </div>

                                <div className="group relative">
                                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-brand-600 transition-colors">
                                        <Lock size={20} />
                                    </div>
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        name="password"
                                        required
                                        minLength={10}
                                        maxLength={128}
                                        autoComplete="current-password"
                                        value={formData.password}
                                        onChange={handleChange}
                                        placeholder="Password (min 10 chars)"
                                        className="w-full pl-14 pr-14 py-5 bg-[#f8f9ff] border-2 border-transparent rounded-[24px] text-sm font-bold text-gray-700 outline-none focus:bg-white focus:border-brand-100 focus:ring-8 focus:ring-brand-50/50 transition-all placeholder:text-gray-300"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-brand-600 transition-colors focus:outline-none"
                                    >
                                        {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                                    </button>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isLoading}
                                    className="w-full bg-black  text-primary-foreground rounded-[24px] py-5 text-base font-black shadow-2xl shadow-brand-200 hover:bg-brand-700 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-3"
                                >
                                    {isLoading ? (
                                        <motion.div
                                            animate={{ rotate: 360 }}
                                            transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                                            className="w-6 h-6 border-3 border-white/30 border-t-white rounded-full"
                                        />
                                    ) : (
                                        <>
                                            <span>{isLogin ? 'Login Now' : 'Create Account'}</span>
                                            <ArrowRight size={20} />
                                        </>
                                    )}
                                </button>
                            </form>
                            )}

                        </motion.div>
                    </AnimatePresence>
                </div>

                {/* Right Side: Illustration & Curve */}
                <div className="hidden md:flex w-[55%] relative bg-[#f8f9ff] overflow-hidden items-center justify-center">
                    <div className="absolute top-8 right-8 z-30">
                        <div className="w-20 h-20 rounded-2xl bg-white/85 backdrop-blur-sm border border-brand-100 shadow-[0_12px_30px_rgba(79,70,229,0.18)] flex items-center justify-center overflow-hidden">
                            {logoUrl ? (
                                <img
                                    src={logoUrl}
                                    alt={`${appName} logo`}
                                    className="w-14 h-14 object-contain"
                                />
                            ) : (
                                <ShieldCheck size={30} className="text-brand-600" />
                            )}
                        </div>
                    </div>
                    {/* The Smooth Curve (SVG) */}
                    <div className="absolute inset-y-0 -left-1 w-[200px] z-20">
                        <svg className="h-full w-full fill-white" preserveAspectRatio="none" viewBox="0 0 100 100">
                            <path d="M 0 0 C 40 0, 100 20, 100 50 C 100 80, 40 100, 0 100 Z"></path>
                        </svg>
                    </div>

                    {/* Lottie Animation Scene */}
                    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-20">
                        {/* Glow Effect Backdrop */}
                        <div className="absolute w-64 h-64 bg-brand-400/20 rounded-full blur-[80px]" />

                        <motion.div
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.3, duration: 1, type: "spring" }}
                            className="w-full max-w-[400px] relative z-10"
                        >
                            <Lottie
                                animationData={backendAnimation}
                                loop={true}
                                className="w-full h-auto drop-shadow-[0_20px_40px_rgba(79,70,229,0.15)]"
                            />
                        </motion.div>

                    </div>

                    {/* Subtle Texture */}
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(79,70,229,0.05)_0%,transparent_100%)]"></div>
                </div>
            </motion.div>

            {/* Verification Label */}
            <div className="absolute bottom-8 text-gray-400 font-bold text-[10px] tracking-[5px] uppercase flex items-center gap-3">
                <div className="w-8 h-[1px] bg-gray-200"></div>
                {`Protected by ${appName} Security`}
                <div className="w-8 h-[1px] bg-gray-200"></div>
            </div>
        </div>
    );
};

export default AdminAuth;
