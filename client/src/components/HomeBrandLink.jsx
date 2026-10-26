import { Link } from "react-router-dom";
import BrandLogo from "./BrandLogo.jsx";

export default function HomeBrandLink() {
  return <Link className="superhype-home-button" to="/" aria-label="Go to SuperHype home">
    <BrandLogo />
  </Link>;
}
