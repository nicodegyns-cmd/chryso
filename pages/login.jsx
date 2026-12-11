import LogoHeader from '../components/LogoHeader'
import LoginForm from '../components/LoginForm'
import ThemeToggle from '../components/ThemeToggle'

export default function LoginPage() {
  return (
    <div className="page-root login-page">
      <div className="login-theme-slot">
        <ThemeToggle variant="icon" />
      </div>
      <div className="login-card">
        <LogoHeader />
        <LoginForm />
      </div>
    </div>
  )
}
