import { Request, Response } from "express";
import * as Yup from "yup";
import Gerencianet from "gn-api-sdk-typescript";
import AppError from "../errors/AppError";

import options from "../config/Gn";
import Company from "../models/Company";
import Invoices from "../models/Invoices";
import { getIO } from "../libs/socket";
import Setting from "../models/Setting";
import UpdateUserService from "../services/UserServices/UpdateUserService";
import Stripe from 'stripe';
var axios = require('axios');
import Plan from "../models/Plan";
import ListWhatsAppsService from "../services/WhatsappService/ListWhatsAppsService";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import * as Sentry from "@sentry/node";
import FinanceiroFatura from "../models/FinanceiroFatura";
import {
  confirmPurchase as confirmAiCreditPurchase,
  parsePurchaseReference
} from "../services/AiCreditStoreService/AiCreditStoreService";
import { confirmSaasInvoicePaid } from "../services/PaymentGatewayService/confirmSaasInvoicePaid";
import { parseSaasInvoiceReference } from "../services/SaasBillingService/CreateInvoiceChargeService";

// const app = express();

export const index = async (req: Request, res: Response): Promise<Response> => {
  const gerencianet = new Gerencianet(options);

  return res.json(gerencianet.getSubscriptions());
};

export const createSubscription = async (
  req: Request,
  res: Response
  ): Promise<Response> => {

  //let mercadopagoURL;
  let stripeURL;
  let pix;
  let qrcode;
  let asaasURL;
  // let key_STRIPE_PRIVATE = process.env.STRIPE_PRIVATE;
  // let key_MP_ACCESS_TOKEN = process.env.MP_ACCESS_TOKEN;
  // let key_GERENCIANET_PIX_KEY = process.env.GERENCIANET_PIX_KEY;
  // let key_ASAAS_TOKEN = process.env.ASAAS_TOKEN;

  let key_STRIPE_PRIVATE = null;
  let key_MP_ACCESS_TOKEN = null;
  let key_GERENCIANET_PIX_KEY = null;
  let key_ASAAS_TOKEN = null;
  let infinitepayHandle = null;
  let infinitepayEnabled = false;
  let infinitepayRedirectUrl = null;

  try {

    const buscacompanyId = 1;
  
    const getasaastoken = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "asaastoken" },
    });
    key_ASAAS_TOKEN = getasaastoken?.value;
  
    const getmptoken = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "mpaccesstoken" },
    });
    key_MP_ACCESS_TOKEN = getmptoken?.value;
  
    const getstripetoken = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "stripeprivatekey" },
    });
    key_STRIPE_PRIVATE = getstripetoken?.value;
  
    const getpixchave = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "efichavepix" },
    });
    key_GERENCIANET_PIX_KEY = getpixchave?.value;

    // InfinitePay: identificada só pelo HANDLE (InfiniteTag) — sem token
    const getInfinitepayHandle = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "infinitepayHandle" },
    });
    infinitepayHandle = getInfinitepayHandle?.value;

    const getInfinitepayEnabled = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "infinitepayEnabled" },
    });
    infinitepayEnabled = getInfinitepayEnabled?.value === "enabled";

    const getInfinitepayRedirect = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "infinitepayRedirectUrl" },
    });
    infinitepayRedirectUrl = getInfinitepayRedirect?.value;

  } catch (error) {
    console.error("Error retrieving settings:", error);
  }

  const gerencianet = new Gerencianet(options);
  const { companyId } = req.user;

  const schema = Yup.object().shape({
    price: Yup.string().required(),
    users: Yup.string().required(),
    connections: Yup.string().required()
  });

  if (!(await schema.isValid(req.body))) {
    console.log("Erro linha 32")
    throw new AppError("Dados Incorretos - Contate o Suporte!", 400);
  }  

  const {
    firstName,
    price,
    users,
    connections,
    address2,
    city,
    state,
    zipcode,
    country,
    plan,
    invoiceId
  } = req.body;


const valor = Number(price.toLocaleString("pt-br", { minimumFractionDigits: 2 }).replace(",", "."));
const valorext = price;

async function createMercadoPagoPreference() {
  if (key_MP_ACCESS_TOKEN) {
    const mercadopago = require("mercadopago");
    mercadopago.configure({
      access_token: key_MP_ACCESS_TOKEN
    });

    let preference = {
      external_reference: String(invoiceId),
      notification_url: String(process.env.MP_NOTIFICATION_URL),
      items: [
        {
          title: `#Fatura:${invoiceId}`,
          unit_price: valor,
          quantity: 1
        }
      ]
    };

    try {
      const response = await mercadopago.preferences.create(preference);
      //console.log("mercres", response);
      let mercadopagoURLb = response.body.init_point;
      //console.log("XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX");
      //console.log(mercadopagoURLb);
      return mercadopagoURLb; // Retorna o valor para uso externo
    } catch (error) {
      console.log(error);
      return null; // Em caso de erro, retorna null ou um valor padrão adequado
    }
  }
}

const mercadopagoURL = await createMercadoPagoPreference();

console.log(mercadopagoURL);

if (key_ASAAS_TOKEN && valor > 10) {

var optionsGetAsaas = {
  method: 'POST',
  url: `https://api.asaas.com/v3/paymentLinks`,
  headers: {
    'Content-Type': 'application/json',
    'access_token': key_ASAAS_TOKEN
  },
  data: {
    "name": `#Fatura:${invoiceId}`,
    "description": `#Fatura:${invoiceId}`,
    //"endDate": "2021-02-05",
    "value": price.toLocaleString("pt-br", { minimumFractionDigits: 2 }).replace(",", "."),
    //"value": "50",
    "billingType": "UNDEFINED",
    "chargeType": "DETACHED",
    "dueDateLimitDays": 1,
    "subscriptionCycle": null,
    "maxInstallmentCount": 1,
    "notificationEnabled": true
  }
};


  while (asaasURL === undefined) {
    try {
      const response = await axios.request(optionsGetAsaas);
      asaasURL = response.data.url;

      console.log('asaasURL:', asaasURL);

      // Handle the response here
      // You can proceed with the rest of your code that depends on asaasURL
    } catch (error) {
      console.error('Error:', error);
    }
  }
  



}

//console.log(asaasURL);



if(key_STRIPE_PRIVATE){

const stripe = new Stripe(key_STRIPE_PRIVATE, {
  apiVersion: '2022-11-15',
});

  const sessionStripe = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'brl',
            product_data: {
              name: `#Fatura:${invoiceId}`,
            },
            unit_amount: price.toLocaleString("pt-br", { minimumFractionDigits: 2 }).replace(",", "").replace(".", ""), // Replace with the actual amount in cents
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: process.env.STRIPE_OK_URL,
      cancel_url: process.env.STRIPE_CANCEL_URL,
    });


  const invoicesX = await Invoices.findByPk(invoiceId);
  const invoiX = await invoicesX.update({
  	id: invoiceId,
    stripe_id: sessionStripe.id
  });

  //console.log(sessionStripe);

  stripeURL = sessionStripe.url;
  
}

if(key_GERENCIANET_PIX_KEY){

  const body = {
    calendario: {
      expiracao: 3600
    },
    valor: {
      original: price.toLocaleString("pt-br", { minimumFractionDigits: 2 }).replace(",", ".")
    },
    chave: key_GERENCIANET_PIX_KEY,
    solicitacaoPagador: `#Fatura:${invoiceId}`
    };

  try {
  
    pix = await gerencianet.pixCreateImmediateCharge(null, body);

    qrcode = await gerencianet.pixGenerateQRCode({
      id: pix.loc.id
    });

    

  } catch (error) {
    console.log(error);
    //throw new AppError("Validation fails", 400);
  }

}

// InfinitePay (Checkout): link com order_nsu "invoice-<id>" — o webhook
// /webhook/payments/infinitepay confirma e estende a assinatura.
let infinitepayURL;
if (infinitepayEnabled && infinitepayHandle) {
  try {
    const { createInfinitePayLink, toCents } = await import(
      "../services/PaymentGatewayService/infinitePay"
    );
    const backendUrl = (process.env.BACKEND_URL || "").replace(/\/$/, "");
    const result = await createInfinitePayLink({
      handle: infinitepayHandle,
      amountCents: toCents(valor),
      description: `#Fatura:${invoiceId}`,
      orderNsu: `invoice-${invoiceId}`,
      redirectUrl: infinitepayRedirectUrl || process.env.FRONTEND_URL,
      webhookUrl: backendUrl
        ? `${backendUrl}/webhook/payments/infinitepay`
        : undefined
    });
    infinitepayURL = result.url;
  } catch (error) {
    console.error("[InfinitePay] falha ao gerar link da assinatura:", error);
  }
}

const updateCompany = await Company.findOne();

if (!updateCompany) {
	throw new AppError("Company not found", 404);
}

	return res.json({
      ...pix,
      valorext,
      qrcode,
	  stripeURL,
      mercadopagoURL,
      asaasURL,
      infinitepayURL,
    });


};

export const createWebhook = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const schema = Yup.object().shape({
    chave: Yup.string().required(),
    url: Yup.string().required()
  });

  console.log(req.body);

  try {
    await schema.validate(req.body, { abortEarly: false });
  } catch (err) {
    if (err instanceof Yup.ValidationError) {
      const errors = err.errors.join('\n');
      throw new AppError(`Validation error(s):\n${errors}`, 400);
    } else {
      throw err;
    }
  }

  const { chave, url } = req.body;

  const body = {
    webhookUrl: url
  };

  const params = {
    chave
  };

  try {
    const gerencianet = new Gerencianet(options);
    const create = await gerencianet.pixConfigWebhook(params, body);
    return res.json(create);
  } catch (error) {
    console.log(error);
  }
};

export const webhook = async (
  req: Request,
  res: Response
  ): Promise<Response> => {
  const { type } = req.params;
  const { evento } = req.body;

  //console.log(req.body);
  //console.log(req.params);

  if (evento === "teste_webhook") {
    return res.json({ ok: true });
  }
  if (req.body.pix) {
    const gerencianet = new Gerencianet(options);
    req.body.pix.forEach(async (pix: any) => {
      const detahe = await gerencianet.pixDetailCharge({
        txid: pix.txid
      });

      if (detahe.status === "CONCLUIDA") {
        const { solicitacaoPagador } = detahe;

        // Loja de créditos de IA: solicitacaoPagador "aicredits_<purchaseId>"
        const aiCreditPurchaseId = parsePurchaseReference(solicitacaoPagador);
        if (aiCreditPurchaseId) {
          await confirmAiCreditPurchase(aiCreditPurchaseId, {
            provider: "efi",
            txid: pix.txid,
            endToEndId: pix.endToEndId,
            value: pix.valor
          });
          return;
        }

        await confirmSaasInvoicePaid(Number(solicitacaoPagador.replace("#Fatura:", "")), {
          provider: "efi",
          txid: pix.txid,
          endToEndId: pix.endToEndId,
          value: pix.valor
        });

      }
    });

  }

  return res.json({ ok: true });
};




export const stripewebhook = async (
  req: Request,
  res: Response
  ): Promise<Response> => {
  const { type } = req.params;
  const { evento } = req.body;

  //console.log(req.body);
  //console.log(req.params);

  if (req.body.data.object.id) {
   
      if (req.body.type === "checkout.session.completed") {
      
        const stripe_id = req.body.data.object.id;

        // Loja de créditos de IA: client_reference_id "aicredits_<purchaseId>"
        const stripeObject = req.body.data.object || {};
        const aiCreditPurchaseId =
          parsePurchaseReference(stripeObject.client_reference_id) ||
          (stripeObject.metadata?.origin === "ai-credits"
            ? Number(stripeObject.metadata?.purchaseId) || null
            : null);
        if (aiCreditPurchaseId) {
          await confirmAiCreditPurchase(aiCreditPurchaseId, {
            provider: "stripe",
            sessionId: stripe_id,
            paymentIntent: req.body.data.object.payment_intent,
            amountTotal: req.body.data.object.amount_total
          });
          return res.json({ ok: true });
        }
      
        const invoices = await Invoices.findOne({ where: { stripe_id: stripe_id } });
        const saasInvoiceId =
          parseSaasInvoiceReference(stripeObject.client_reference_id) ||
          (stripeObject.metadata?.origin === "saas-invoice" ? Number(stripeObject.metadata?.invoiceId) || null : null) ||
          (invoices ? Number(invoices.id) : null);
        if (saasInvoiceId) {
          await confirmSaasInvoicePaid(saasInvoiceId, {
            provider: "stripe",
            sessionId: stripe_id,
            paymentIntent: stripeObject.payment_intent,
            amountTotal: stripeObject.amount_total
          });
        }
      
    }
  
  }

return res.json({ ok: true });
  
};


export const mercadopagowebhook = async (
  req: Request,
  res: Response
): Promise<void> => {

  //console.log(req.body);
  //console.log(req.params);


  let key_MP_ACCESS_TOKEN = null;


  try {
    
    const buscacompanyId = 1;
  
  
    const getmptoken = await Setting.findOne({
      where: { companyId: buscacompanyId, key: "mpaccesstoken" },
    });
    key_MP_ACCESS_TOKEN = getmptoken?.value;
  
  } catch (error) {
    console.error("Error retrieving settings:", error);
  }

  const mercadopago = require("mercadopago");
  mercadopago.configure({
    access_token: key_MP_ACCESS_TOKEN,
  });
  
  //console.log("*********************************");
  //console.log(req.body.id);
  //console.log("*********************************");

  if (req.body.action === "payment.updated") {
  
  
  	try {
    	const payment = await mercadopago.payment.get(req.body.data.id);
    
    	console.log('DETALHES DO PAGAMENTO:', payment.body);
        console.log('ID DA FATURA:', payment.body.external_reference);
    
    	if(!payment.body.transaction_details.transaction_id){
        	console.log('SEM PAGAMENTO:', payment.body.external_reference);
        	return;
        }

        // Loja de créditos de IA: external_reference "aicredits_<purchaseId>"
        const aiCreditPurchaseId = parsePurchaseReference(payment.body.external_reference);
        if (aiCreditPurchaseId) {
          await confirmAiCreditPurchase(aiCreditPurchaseId, {
            provider: "mercadopago",
            paymentId: req.body.data.id,
            transactionId: payment.body.transaction_details.transaction_id,
            value: payment.body.transaction_amount
          });
          res.status(200).json({ ok: true });
          return;
        }

        // Fatura da assinatura: confirmação unificada (renova, gera próximas faturas, reativa).
        await confirmSaasInvoicePaid(Number(payment.body.external_reference), {
          provider: "mercadopago",
          paymentId: req.body.data.id,
          txid: payment.body.transaction_details.transaction_id,
          value: payment.body.transaction_amount
        });

    	res.status(200).json(payment.body);
  	} catch (error) {
    	console.error('Erro ao tentar ler o pagamento:', error);
    	res.status(500).json({ error: 'Erro ao identificar o pagamento' });
  	}  
  
  
  }

  
};


export const asaaswebhook = async (
  req: Request,
  res: Response
): Promise<void> => {

  // Sempre responde 200 (Asaas suspende o webhook após falhas consecutivas).
  res.status(200).json({ ok: true });

  try {
    const event = req.body?.event;
    const payment = req.body?.payment;

    if (
      payment &&
      ["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"].includes(String(event))
    ) {
      // Loja de créditos de IA: externalReference "aicredits_<purchaseId>"
      const purchaseId = parsePurchaseReference(payment.externalReference);
      if (purchaseId) {
        await confirmAiCreditPurchase(purchaseId, {
          provider: "asaas",
          event,
          paymentId: payment.id,
          value: payment.value,
          billingType: payment.billingType
        });
      }

      // Fatura da assinatura (Meu Plano): externalReference "saas_invoice_<id>"
      const saasInvoiceId = parseSaasInvoiceReference(payment.externalReference);
      if (saasInvoiceId) {
        await confirmSaasInvoicePaid(saasInvoiceId, {
          provider: "asaas",
          event,
          paymentId: payment.id,
          value: payment.value,
          billingType: payment.billingType
        });
      }
    }
  } catch (err) {
    Sentry.captureException(err);
    console.error("[asaaswebhook] erro ao processar evento:", err);
  }

};
