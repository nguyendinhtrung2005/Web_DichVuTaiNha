"use client"
import {Hero,ServiceTicker,FeaturedServices,ProcessSection,BenefitsSection,FaqSection,CtaSection} from '@/components/customer/home-sections'
export function Home(){return <div className="ch-home"><Hero/><ServiceTicker/><FeaturedServices/><BenefitsSection/><ProcessSection/><FaqSection/><CtaSection/></div>}
export { Services } from '@/components/customer/service-pages'
export { CustomerBooking as Booking } from '@/components/customer/customer-booking'
