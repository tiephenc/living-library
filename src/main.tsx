import { createRoot } from "react-dom/client";
import "@fontsource/shippori-mincho/latin-500.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "@fontsource/im-fell-dw-pica/latin-400-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/views.css";
import App from "./App";
import { Boundary } from "./ui/boundary";

createRoot(document.getElementById("root")!).render(<Boundary><App /></Boundary>);
