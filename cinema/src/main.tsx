import { createRoot } from "react-dom/client";
import "@fontsource/shippori-mincho/latin-500.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "@fontsource/im-fell-dw-pica/latin-400-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "../../src/styles/base.css";
import "../../src/styles/components.css";
import "../../src/styles/views.css";
import "./cinema.css";
import App from "./App";
import { Boundary } from "../../src/ui/boundary";

createRoot(document.getElementById("root")!).render(<Boundary><App /></Boundary>);
