import { useEffect } from 'react'
import { useRouter } from 'next/router'

export default function AdminMissionsIndexPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/admin/missions/create')
  }, [router])

  return null
}
