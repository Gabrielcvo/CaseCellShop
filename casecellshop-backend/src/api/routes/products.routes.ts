import { Router } from "express";
import { ProductsQuerySchema } from "../middleware/schemas";
import { listProducts } from "../../services/product.service";

export const productsRouter = Router();

productsRouter.get("/", (req, res, next) => {
  try {
    const { page, limit } = ProductsQuerySchema.parse(req.query);
    res.json(listProducts(page, limit));
  } catch (err) {
    next(err);
  }
});
