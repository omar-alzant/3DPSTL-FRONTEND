import { CART_ENABLED } from "../config/site";
import Button from 'react-bootstrap/Button';
import Container from 'react-bootstrap/Container';
import Nav from 'react-bootstrap/Nav';
import Navbar from 'react-bootstrap/Navbar';
import Offcanvas from 'react-bootstrap/Offcanvas';
import React, { useState,  useRef } from "react";
import { useNavigate } from "react-router-dom";
import LogoutButton from './Logout';
import { useCart } from '../context/CartContext';
import { Badge, Image, Overlay, Popover } from 'react-bootstrap';
import { NavLink } from "react-router-dom";
import GlobalSearch from './GlobalSearch';
import { useAuth } from '../context/AuthContext';
import CategoryMenu from './CategoryMenu';
import CreditBadge from './CreditBadge';
import FilamentCartBadge from './FilamentCartBadge';
import { CiShoppingCart } from "react-icons/ci";
import useAdminSummary from "../hooks/useAdminSummary";
import '../Style/Navbar.css'
import { useLang, LangToggle } from '../i18n/LanguageContext';
import { useTheme, ThemeToggle } from '../context/ThemeContext';


function NavbarComp() {
  const { theme } = useTheme();
  const { tx } = useLang();
  const [show, setShow] = useState(false);
  const { cart } = useCart();
  const target = useRef(null);
  const navigate = useNavigate();
  const [showOffcanvas, setShowOffcanvas] = useState(false);

  const { email, isAdmin, profile, loading } = useAuth();
  const adminSummary = useAdminSummary(!!isAdmin);
  if (loading) {
          return null; 
      }

  return (
    <div className="bg-body-h">
      {[ 'lg'].map((expand) => (
        <Navbar key={'lg'} expand={expand} className="kids-navbar">
        <Container fluid>
            <Navbar.Brand href="/">
              {/* <Image src="/logoIco.svg" height={"30px"} style={{objectFit: "cover"}}/> */}
              <Image
                src={theme === 'light' ? "/logo-light.png" : "/logo.png"}
                className="nav-logo"
                alt="3DSTL"
                style={{
                  objectFit: "contain",
                  filter: "drop-shadow(0 0 8px rgba(106, 77, 255,0.4))"
                }}
              />            
            </Navbar.Brand>
            {/* رصيد الكريدت: ظاهر دائماً (حتى على الهاتف خارج القائمة)، وفي آخر الشريط على الشاشات الكبيرة */}
            <div className="ms-auto me-2 order-lg-last ms-lg-2 me-lg-0 d-flex align-items-center gap-2">
              <ThemeToggle />
              <LangToggle />
              <FilamentCartBadge />
              <CreditBadge />
            </div>
            <Navbar.Toggle 
              aria-controls={`offcanvasNavbar-expand-${expand}`}
              className="nav-burger"
              title={tx('Menu', 'القائمة')}
              onClick={() => setShowOffcanvas(true)}            
             >
              </Navbar.Toggle>            
             
             <Navbar.Offcanvas
              show={showOffcanvas}
              style={{
                background: "var(--brand-bg)",
                borderInlineStart: "1px solid var(--brand-border)"
              }}
              onHide={() => setShowOffcanvas(false)}
              id={`offcanvasNavbar-expand-${expand}`}
              aria-labelledby={`offcanvasNavbarLabel-expand-${expand}`}
              placement="end"
            >
              <Offcanvas.Header closeButton style={{borderBottom: "1px solid var(--brand-border)"}}>
                <Offcanvas.Title id={`offcanvasNavbarLabel-expand-${expand}`} className='d-flex align-items-center justify-items-between'>
                  <Image src={theme === 'light' ? "/logo-light.png" : "/logo.png"} height={"30px"} style={{objectFit: "cover"}}/>
                 
                </Offcanvas.Title>

              </Offcanvas.Header>
              <Offcanvas.Body>
                <Nav className="d-flex align-content-center justify-content-center flex-grow-1 pe-3">
                  
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}
                      to="/"
                      className="kids-nav-link m-1 justify-content-center align-items-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Home', 'الرئيسية')}
                    </Nav.Link> 
                  {isAdmin && <Nav.Link
                    onClick={() => setShowOffcanvas(false)}

                      as={NavLink}
                      to="/admin"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Admin', 'الإدارة')}
                      {adminSummary.total > 0 && (
                        <span className="admin-count ms-1" title={tx('Waiting for review', 'بانتظار المراجعة')}>{adminSummary.total}</span>
                      )}
                    </Nav.Link>}
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/our-works"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {CART_ENABLED ? tx('Shop', 'المتجر') : tx('Our Works', 'أعمالنا')}
                    </Nav.Link>
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/studio"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Studio', 'الاستوديو')}
                    </Nav.Link>
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/filament"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Filament', 'فيلامنت')}
                    </Nav.Link>
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/filamentColors"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Colors', 'الألوان')}
                    </Nav.Link>
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/terms"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('Terms', 'الشروط')}
                    </Nav.Link>
                  <Nav.Link
                      as={NavLink}
                      onClick={() => setShowOffcanvas(false)}

                      to="/aboutUS"
                      className="kids-nav-link m-1 align-items-center justify-content-center text-center"
                      style={{
                        textDecoration: "none",
                      }}
                    >
                      {tx('About Us', 'من نحن')}
                    </Nav.Link>
                  {CART_ENABLED && <Nav.Link
                    as={NavLink}
                    to="/cart"
                    onClick={() => setShowOffcanvas(false)}

                    className="kids-nav-link d-flex align-items-center justify-content-center gap-2 m-1"
                  >
                    <CiShoppingCart size="1.5rem" />
                    <Badge
                      style={{
                        background: "var(--brand-gradient)",
                        border: "none"
                      }}
                    >
                      {cart.length}
                    </Badge>                  </Nav.Link>}
                      <hr />
                      <div 
                  className=" m-1 text-center"
                >
                {profile ? 
                  <>
                    <Image 
                        onClick={() => setShow(!show)}
                        ref={target}
                      className='cursor kids-avatar' src={profile.avatar || '/thumbnail.png'} width={'50px'} height={'50px'} roundedCircle 
                    />
                    <Overlay
                      target={target.current}
                      show={show}
                      placement="bottom-end"
                      zIndex={9999}
                      rootClose
                      onHide={() => setShow(false)}
                    >
                      <Popover className="kids-profile-popover">
                        <Popover.Header className="kids-popover-header">
                          <div className="d-flex align-items-center gap-2">
                            <Image
                              src={profile.avatar || "/thumbnail.png"}
                              width={42}
                              height={42}
                              roundedCircle
                            />
                            <div className="text-start">
                              <div className="fw-semibold">{profile.full_name}</div>
                              <small className="text-muted">{email}</small>
                            </div>
                          </div>
                        </Popover.Header>

                        <Popover.Body className="kids-popover-body">
                          <Button
                            variant="light"
                            className="d-flex justify-content-center w-100 kids-nav-link"
                            onClick={() => {
                              navigate("/profile");
                              setShow(false);
                              setShowOffcanvas(false);
                            }}
                          >
                            {tx('My Profile', 'حسابي')}
                          </Button>

                          <div className="kids-popover-divider" />

                          <LogoutButton
                            variant="danger"
                            onClose={() => {
                              setShow(false);
                              setShowOffcanvas(false);
                            }}
                          />
                        </Popover.Body>
                      </Popover>
                    </Overlay>


                  </>
                  :
                    <LogoutButton />
                  }
                </div>
                </Nav>
                <div className="d-lg-none">
                {/* <GlobalSearch onClose={() => setShowOffcanvas(false)} /> */}

                  <CategoryMenu onNavigate={() => setShowOffcanvas(false)} />
                </div>
              </Offcanvas.Body>
            </Navbar.Offcanvas>
          </Container>
        </Navbar>
      ))}
  <div className="dev-note minimal">
  Beta version — improvements are ongoing.
</div>
                <GlobalSearch onNavigate={() => setShowOffcanvas(false)} />

      <div className="d-none d-lg-block c-white">
          <CategoryMenu onNavigate={() => setShowOffcanvas(false)} />
      </div>

    </div>
  );
}

export default NavbarComp;