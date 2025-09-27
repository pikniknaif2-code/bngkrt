const { Telegraf, Markup } = require('telegraf');
const config = require('./config/config');
const { toSmallCaps } = require('./utils/textFormatter');
const WebScraper = require('./services/scraper');
const StockChecker = require('./services/stockChecker');
const PPRChecker = require('./services/pprChecker');
const ProductionChecker = require('./services/productionChecker');
const CashProductionChecker = require('./services/cashProductionChecker');
const PurchaseChecker = require('./services/purchaseChecker');
const SalesChecker = require('./services/salesChecker');
const AdjustmentChecker = require('./services/adjustmentChecker');
const ConfirmStockChecker = require('./services/confirmStockChecker');
const PurchaseTransactionChecker = require('./services/purchaseTransactionChecker');
const ReturChecker = require('./services/returChecker');
const ConfirmReturChecker = require('./services/confirmReturChecker');
const ConfirmPPRChecker = require('./services/confirmPPRChecker');
const AbsensiChecker = require('./services/absensiChecker');
const PiutangChecker = require('./services/piutangChecker');
const TransferStockChecker = require('./services/transferStockChecker');
const keyboards = require('./keyboards/inlineKeyboards');

const bot = new Telegraf(config.BOT_TOKEN);
let scraper = null; // Move scraper to global scope
let pprChecker = null; // Add pprChecker to global scope
let productionChecker = null; // Add productionChecker to global scope
let cashProductionChecker = null; // Add cashProductionChecker to global scope
let purchaseChecker = null; // Add purchaseChecker to global scope
let salesChecker = null; // Add salesChecker to global scope
let adjustmentChecker = null; // Add adjustmentChecker to global scope
let confirmStockChecker = null; // Add confirmStockChecker to global scope
let purchaseTransactionChecker = null; // Add purchaseTransactionChecker to global scope
let returChecker = null; // Add returChecker to global scope
let confirmReturChecker = null; // Add confirmReturChecker to global scope
let absensiChecker = null; // Add absensiChecker to global scope
let confirmPPRChecker = null; // Add confirmPPRChecker to global scope
let piutangChecker = null; // Add piutangChecker to global scope
let transferStockChecker = null; // Add transferStockChecker to global scope

const CHECK_INTERVAL = 5 * 60 * 1000; // Check every 5 minutes
let lastNotifiedUsers = new Set();

// Add debug logging for all actions
bot.use(async (ctx, next) => {
    if (ctx.callbackQuery) {
        console.log(`🔍 Action received: ${ctx.callbackQuery.data}`);
    }
    return next();
});

// Add command for initial menu
bot.command('start', async (ctx) => {
    try {
        const username = ctx.from.first_name;
        await ctx.reply(`🌟 Welcome ${username}!\n\nPlease use the menu below:`, {
            parse_mode: 'HTML',
            ...keyboards.preLoginMenu
        });
    } catch (error) {
        console.error('Start command error:', error);
    }
});

// Update scraping action handler
bot.action('start_scrape', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        await ctx.editMessageText('🔄 Starting login process...');
        
        scraper = new WebScraper(); // Assign to global scraper
        await scraper.initBrowser(false);
        const loginSuccess = await scraper.loginWithCookie();
        
        if (loginSuccess) {
            // Use paginated main menu
            await ctx.editMessageText('✅ sᴜᴄᴄᴇssғᴜʟʟʏ ʟᴏɢɡᴇᴅ ɪɴ ᴛᴏ ᴘᴏʀᴛᴀʟ!\n\n🏠 ᴍᴀɪɴ ᴍᴇɴᴜ:', keyboards.getPaginatedMainMenu(1));
            
            // Start order checking after successful login
            startOrderChecking(ctx.chat.id);
        } else {
            await ctx.editMessageText('❌ ʟᴏɡɪɴ ғᴀɪʟᴇᴅ. ᴘʟᴇᴀsᴇ ᴛʀʏ ᴀɢᴀɪɴ.', keyboards.preLoginMenu);
        }
    } catch (error) {
        console.error('Scraping error:', error);
        await ctx.editMessageText('⚠️ ᴇʀʀᴏʀ ᴏᴄᴄᴜʀʀᴇᴅ ᴅᴜʀɪɴɢ ʟᴏɡɪɴ.', keyboards.preLoginMenu);
    }
});

// Add order checking function
async function startOrderChecking(chatId) {
    if (!pprChecker) {
        pprChecker = new PPRChecker(scraper.page);
    }

    setInterval(async () => {
        try {
            const newOrders = await pprChecker.checkNewOrders();
            if (newOrders && newOrders.length > 0) {
                const message = pprChecker.formatNewOrderNotification(newOrders);
                if (message) {
                    await bot.telegram.sendMessage(chatId, message, {
                        parse_mode: 'HTML',
                        ...keyboards.postLoginMenu
                    });
                }
            }
        } catch (error) {
            console.error('Order checking error:', error);
        }
    }, CHECK_INTERVAL);
}

// Add state management for user actions
const userStates = new Map();

// Update check_stock action handler
bot.action('check_stock', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        userStates.set(ctx.from.id, 'awaiting_item_name');
        await ctx.editMessageText('📝 Please enter item name (Example: KARET 07 P - KG)');
        
    } catch (error) {
        console.error('Stock check error:', error);
        await ctx.editMessageText('⚠️ Error occurred. Please try again.', keyboards.postLoginMenu);
    }
});

// Handle text messages for item search
bot.on('text', async (ctx) => {
    const userId = ctx.from.id;
    const state = userStates.get(userId);
    const text = ctx.message.text;

    if (state === 'awaiting_item_name') {
        try {
            // Support multiple items: "07 p,11 p,55 p"
            const itemNames = ctx.message.text;
            const searchMessage = await ctx.reply('🔍 Searching...');

            const stockChecker = new StockChecker(scraper.page);
            const result = await stockChecker.searchStock(itemNames);

            if (result.success && result.data.length > 0) {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    searchMessage.message_id,
                    null,
                    stockChecker.formatStockResult(result.data),
                    { 
                        parse_mode: 'HTML',
                        disable_web_page_preview: true
                    }
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    searchMessage.message_id,
                    null,
                    '❌ No stock data found for your search.'
                );
            }

        } catch (error) {
            console.error('Search error:', error);
            await ctx.reply('⚠️ Error occurred while searching stock data.');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_ppr_id' && text.match(/^25\d{7}$/)) { // PPR ID format
        try {
            const pprId = text;
            const loadingMsg = await ctx.reply('🔍 Fetching PPR details...');

            if (!pprChecker) {
                pprChecker = new PPRChecker(scraper.page);
            }

            await pprChecker.ensureDataLoaded();
            const result = await pprChecker.getDetailData(pprId);
            
            if (result && result.type === 'image') {
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find PPR with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('PPR detail error:', error);
            await ctx.reply('⚠️ Error fetching PPR details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_production_id' && text.match(/^25\d{7}$/)) { // Production ID format
        try {
            const productionId = text;
            const loadingMsg = await ctx.reply('🔍 Fetching Production details...');

            if (!productionChecker) {
                productionChecker = new ProductionChecker(scraper.page);
            }

            await productionChecker.ensureDataLoaded();
            const result = await productionChecker.getProductionDetail(productionId);
            
            if (result && result.type === 'multiple_images') {
                // Send multiple screenshots
                for (const screenshot of result.screenshots) {
                    await ctx.replyWithPhoto({ 
                        source: screenshot.data 
                    }, { 
                        caption: `🏭 Detail Produksi #${result.productionId} (Part ${screenshot.part}/${screenshot.total})`,
                        parse_mode: 'HTML'
                    });
                    
                    // Small delay between images
                    await new Promise(r => setTimeout(r, 500));
                }
            } else if (result && result.type === 'image') {
                // Single screenshot (fallback for modal)
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find Production with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('Production detail error:', error);
            await ctx.reply('⚠️ Error fetching Production details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_cash_production_id' && text.match(/^25\d{7}$/)) { // Cash Production ID format
        try {
            const cashProductionId = text;
            const loadingMsg = await ctx.reply('💰 Fetching Cash Production details...');

            if (!cashProductionChecker) {
                cashProductionChecker = new CashProductionChecker(scraper.page);
            }

            await cashProductionChecker.ensureDataLoaded();
            const result = await cashProductionChecker.getCashProductionDetail(cashProductionId);
            
            if (result && result.type === 'multiple_images') {
                // Send multiple screenshots
                for (const screenshot of result.screenshots) {
                    await ctx.replyWithPhoto({ 
                        source: screenshot.data 
                    }, { 
                        caption: `💰 Cash Payment Produksi #${result.productionId} (Part ${screenshot.part}/${screenshot.total})`,
                        parse_mode: 'HTML'
                    });
                    
                    // Small delay between images
                    await new Promise(r => setTimeout(r, 500));
                }
            } else if (result && result.type === 'image') {
                // Single screenshot (fallback for modal)
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find Cash Production with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('Cash Production detail error:', error);
            await ctx.reply('⚠️ Error fetching Cash Production details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_employee_name') { // New state for employee name
        try {
            const employeeName = text;
            const loadingMsg = await ctx.reply(`🔍 Searching Cash Production data for employee: ${employeeName}...`);

            if (!cashProductionChecker) {
                cashProductionChecker = new CashProductionChecker(scraper.page);
            }

            const result = await cashProductionChecker.fetchCashProductionByEmployee(employeeName);
            
            if (result.success) {
                const message = cashProductionChecker.formatEmployeeResult(result.data, result.employeeName);
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    message
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Employee search error:', error);
            await ctx.reply('⚠️ Error searching employee data');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_cash_production_id') {
        if (text.match(/^25\d{7}$/)) {
            // Handle Production ID
            try {
                const cashProductionId = text;
                const loadingMsg = await ctx.reply('💰 Fetching Cash Production details...');

                if (!cashProductionChecker) {
                    cashProductionChecker = new CashProductionChecker(scraper.page);
                }

                await cashProductionChecker.ensureDataLoaded();
                const result = await cashProductionChecker.getCashProductionDetail(cashProductionId);
                
                if (result && result.type === 'multiple_images') {
                    // Send multiple screenshots
                    for (const screenshot of result.screenshots) {
                        await ctx.replyWithPhoto({ 
                            source: screenshot.data 
                        }, { 
                            caption: `💰 Cash Payment Produksi #${result.productionId} (Part ${screenshot.part}/${screenshot.total})`,
                            parse_mode: 'HTML'
                        });
                        
                        // Small delay between images
                        await new Promise(r => setTimeout(r, 500));
                    }
                } else if (result && result.type === 'image') {
                    // Single screenshot (fallback for modal)
                    await ctx.replyWithPhoto({ 
                        source: result.data 
                    }, { 
                        caption: result.caption,
                        parse_mode: 'HTML'
                    });
                } else {
                    await ctx.reply('❌ Could not find Cash Production with that ID');
                }

                await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
            } catch (error) {
                console.error('Cash Production detail error:', error);
                await ctx.reply('⚠️ Error fetching Cash Production details');
            } finally {
                userStates.delete(userId);
                await ctx.reply('Select an option:', keyboards.postLoginMenu);
            }
        } else {
            // Handle Employee Name
            try {
                const employeeName = text;
                const loadingMsg = await ctx.reply(`🔍 Searching Cash Production data for employee: ${employeeName}...`);

                if (!cashProductionChecker) {
                    cashProductionChecker = new CashProductionChecker(scraper.page);
                }

                const result = await cashProductionChecker.fetchCashProductionByEmployee(employeeName);
                
                if (result.success) {
                    const message = cashProductionChecker.formatEmployeeResult(result.data, result.employeeName);
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        loadingMsg.message_id,
                        null,
                        message
                    );
                } else {
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        loadingMsg.message_id,
                        null,
                        `❌ ${result.error}`
                    );
                }

            } catch (error) {
                console.error('Employee search error:', error);
                await ctx.reply('⚠️ Error searching employee data');
            } finally {
                userStates.delete(userId);
                await ctx.reply('Select an option:', keyboards.postLoginMenu);
            }
        }
    } else if (state === 'awaiting_purchase_id' && text.match(/^25\d{7}$/)) { // Purchase ID format
        try {
            const purchaseId = text;
            const loadingMsg = await ctx.reply('🔍 Fetching Purchase details...');

            if (!purchaseChecker) {
                purchaseChecker = new PurchaseChecker(scraper.page);
            }

            await purchaseChecker.ensureDataLoaded();
            const result = await purchaseChecker.getPurchaseDetail(purchaseId);
            
            if (result && result.type === 'multiple_images') {
                // Send multiple screenshots
                for (const screenshot of result.screenshots) {
                    await ctx.replyWithPhoto({ 
                        source: screenshot.data 
                    }, { 
                        caption: `🛒 Detail Purchase #${result.purchaseId} (Part ${screenshot.part}/${screenshot.total})`,
                        parse_mode: 'HTML'
                    });
                    
                    // Small delay between images
                    await new Promise(r => setTimeout(r, 500));
                }
            } else if (result && result.type === 'image') {
                // Single screenshot (fallback for modal)
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find Purchase with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('Purchase detail error:', error);
            await ctx.reply('⚠️ Error fetching Purchase details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_adjustment_id' && text.match(/^25\d{7}$/)) { // Adjustment ID format
        try {
            const adjustmentId = text;
            const loadingMsg = await ctx.reply('📦 Fetching Adjustment details...');

            if (!adjustmentChecker) {
                adjustmentChecker = new AdjustmentChecker(scraper.page);
            }

            await adjustmentChecker.ensureDataLoaded();
            const result = await adjustmentChecker.getAdjustmentDetail(adjustmentId);
            
            if (result && result.type === 'image') {
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find Adjustment with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('Adjustment detail error:', error);
            await ctx.reply('⚠️ Error fetching Adjustment details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_adjustment_id') {
        // Deteksi apakah input adalah ID (angka) atau data create (mengandung koma)
        if (text.match(/^25\d{7}$/)) {
            // Handle Adjustment ID untuk detail
            try {
                const adjustmentId = text;
                const loadingMsg = await ctx.reply('📦 Fetching Adjustment details...');

                if (!adjustmentChecker) {
                    adjustmentChecker = new AdjustmentChecker(scraper.page);
                }

                await adjustmentChecker.ensureDataLoaded();
                const result = await adjustmentChecker.getAdjustmentDetail(adjustmentId);
                
                if (result && result.type === 'image') {
                    await ctx.replyWithPhoto({ 
                        source: result.data 
                    }, { 
                        caption: result.caption,
                        parse_mode: 'HTML'
                    });
                } else {
                    await ctx.reply('❌ Could not find Adjustment with that ID');
                }

                await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
            } catch (error) {
                console.error('Adjustment detail error:', error);
                await ctx.reply('⚠️ Error fetching Adjustment details');
            } finally {
                userStates.delete(userId);
                await ctx.reply('Select an option:', keyboards.postLoginMenu);
            }
        } else if (text.includes(',')) {
            // Handle Adjustment data untuk create
            try {
                const adjustmentData = text;
                const loadingMsg = await ctx.reply('📦 Creating stock adjustment...');

                if (!adjustmentChecker) {
                    adjustmentChecker = new AdjustmentChecker(scraper.page);
                }

                const result = await adjustmentChecker.createAdjustment(adjustmentData);
                
                if (result.success) {
                    const message = `✅ Stock adjustment created successfully!\n\n` +
                                  `📦 Type: ${result.data.stockType}\n` +
                                  `📝 Note: ${result.data.note}\n` +
                                  `📋 Item: ${result.data.itemName}\n` +
                                  `🔢 Quantity: ${result.data.quantity}\n` +
                                  `✅ Auto Approve: ${result.data.autoApprove ? 'Yes' : 'No'}\n` +
                                  `📊 Status: ${result.data.status}\n\n` +
                                  `🎉 The stock adjustment has been submitted and is waiting for approval.`;
                                  
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        loadingMsg.message_id,
                        null,
                        message
                    );
                } else {
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        loadingMsg.message_id,
                        null,
                        `❌ ${result.error}`
                    );
                }

            } catch (error) {
                console.error('Adjustment creation error:', error);
                await ctx.reply('⚠️ Error creating stock adjustment');
            } finally {
                userStates.delete(userId);
                await ctx.reply('Select an option:', keyboards.postLoginMenu);
            }
        } else {
            await ctx.reply('❌ Invalid format. Send ID (example: 250800025) for details or data (Stock Masuk,Note,Item Name,Qty) to create.');
        }
    } else if (state === 'awaiting_confirm_stock_id' && text.match(/^25\d{7}$/)) {
        try {
            const confirmStockId = text;
            const loadingMsg = await ctx.reply('✅ Processing stock adjustment approval...');

            if (!confirmStockChecker) {
                confirmStockChecker = new ConfirmStockChecker(scraper.page);
            }

            const result = await confirmStockChecker.approveStockAdjustment(confirmStockId);
            
            if (result.success) {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `✅ ${result.message}`
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Confirm stock approval error:', error);
            await ctx.reply('⚠️ Error processing stock adjustment approval');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_purchase_transaction_data') {
        try {
            // Expected format: "PL,TOKO AP CIKADU,piutang,0,1234,Bj,1,0"
            const transactionData = text;
            const loadingMsg = await ctx.reply('🛒 Creating purchase transaction...');

            if (!purchaseTransactionChecker) {
                purchaseTransactionChecker = new PurchaseTransactionChecker(scraper.page);
            }

            const result = await purchaseTransactionChecker.createPurchaseTransaction(transactionData);
            
            if (result.success) {
                let message = `✅ Purchase transaction processed successfully!\n\n` +
                              `📋 Type: ${result.data.type}\n` +
                              `🏪 Supplier: ${result.data.supplier}\n` +
                              `💰 Payment: ${result.data.paymentType}\n` +
                              `📅 Termin: ${result.data.termin}\n` +
                              `📄 Invoice: ${result.data.invoice}\n\n` +
                              `📦 Items Processed: ${result.data.itemsProcessed}\n`;
                              
                // Add each item details
                result.data.items.forEach((item, index) => {
                    message += `\n📦 Item ${index + 1}:\n` +
                              `   • Name: ${item.name}\n` +
                              `   • Qty: ${item.qty}\n` +
                              `   • Discount: ${item.discount}`;
                });
                
                message += `\n\n📊 Status: ${result.data.status}\n`;
                
                if (result.data.modalClosed) {
                    message += `\n🎉 ${result.data.note}`;
                } else {
                    message += `\n⚠️ ${result.data.note}`;
                }
                              
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    message
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Purchase transaction creation error:', error);
            await ctx.reply('⚠️ Error creating purchase transaction');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_customer_name') {
        try {
            // Process customer name search
            const customerName = text;
            const loadingMsg = await ctx.reply('🔍 Searching piutang for customer...');

            if (!piutangChecker) {
                piutangChecker = new PiutangChecker(scraper.page);
            }

            const result = await piutangChecker.searchCustomerPiutang(customerName);
            
            if (result.success) {
                const message = piutangChecker.formatCustomerPiutang(result.customerName, result.data);
                              
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    message
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Customer piutang search error:', error);
            await ctx.reply('⚠️ Error searching customer piutang');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_confirm_stock_id' && text.match(/^25\d{7}$/)) {
        // ...existing code...
    } else if (state === 'awaiting_retur_id' && text.match(/^25\d{7}$/)) { // Retur ID format
        try {
            const returId = text;
            const loadingMsg = await ctx.reply('🔄 Fetching Retur details...');

            if (!returChecker) {
                returChecker = new ReturChecker(scraper.page);
            }

            await returChecker.ensureDataLoaded();
            const result = await returChecker.getDetailData(returId);
            
            if (result && result.type === 'image') {
                await ctx.replyWithPhoto({ 
                    source: result.data 
                }, { 
                    caption: result.caption,
                    parse_mode: 'HTML'
                });
            } else {
                await ctx.reply('❌ Could not find Retur with that ID');
            }

            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
        } catch (error) {
            console.error('Retur detail error:', error);
            await ctx.reply('⚠️ Error fetching Retur details');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_confirm_retur_id' && text.match(/^25\d{7}$/)) {
        try {
            const returId = text;
            const loadingMsg = await ctx.reply('✅ Processing retur confirmation...');

            if (!confirmReturChecker) {
                confirmReturChecker = new ConfirmReturChecker(scraper.page);
            }

            const result = await confirmReturChecker.confirmReturTransaction(returId);
            
            if (result.success) {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `✅ ${result.message}\n\n${result.modalClosed ? '🎉 Retur has been confirmed successfully!' : '⚠️ Please verify the confirmation in the portal.'}`
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Confirm retur error:', error);
            await ctx.reply('⚠️ Error processing retur confirmation');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_confirm_ppr_id' && text.match(/^25\d{7}$/)) {
        try {
            const pprId = text;
            const loadingMsg = await ctx.reply('🔍 Processing PPR confirmation...');

            if (!confirmPPRChecker) {
                confirmPPRChecker = new ConfirmPPRChecker(scraper.page);
            }

            const result = await confirmPPRChecker.processPPRConfirmation(pprId);
            
            if (result.success) {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    result.message
                );
                
                // Set state to await delivery data
                confirmPPRChecker.waitingForDeliveryData = true;
                userStates.set(ctx.from.id, 'awaiting_delivery_data');
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
                userStates.delete(userId);
                await ctx.reply('Select an option:', keyboards.postLoginMenu);
            }

        } catch (error) {
            console.error('PPR confirmation error:', error);
            await ctx.reply('⚠️ Error processing PPR confirmation');
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_delivery_data' && confirmPPRChecker && confirmPPRChecker.waitingForDeliveryData) {
        try {
            const deliveryData = text;
            const loadingMsg = await ctx.reply('📝 Filling delivery data...');

            const result = await confirmPPRChecker.fillDeliveryData(deliveryData);
            
            if (result.success) {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    result.message
                );
                
                // Reset state
                confirmPPRChecker.resetState();
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ ${result.error}`
                );
            }

        } catch (error) {
            console.error('Delivery data filling error:', error);
            await ctx.reply('⚠️ Error filling delivery data');
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (state === 'awaiting_transfer_stock_data') {
        try {
            const transferStockData = text;
            const loadingMsg = await ctx.reply('📋 Processing transfer stock data...');

            if (!transferStockChecker) {
                transferStockChecker = new TransferStockChecker();
            }

            // Parse the input data
            const parsedData = transferStockChecker.parseTransferStockInput(transferStockData);
            
            // Navigate to transfer stock page and open modal
            await transferStockChecker.navigateToTransferStock(scraper.page);
            await transferStockChecker.openAddTransferStockModal(scraper.page);
            
            // Fill the form with provided data
            const result = await transferStockChecker.fillTransferStockForm(scraper.page, parsedData);
            
            if (result) {
                let itemsList = '';
                parsedData.items.forEach((item, index) => {
                    itemsList += `   ${index + 1}. ${item.namaBarang} - Qty: ${item.qty}\n`;
                });
                
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `✅ Transfer stock berhasil diproses lengkap!\n\n` +
                    `🏢 Plant Penerima: ${parsedData.plantPenerima}\n` +
                    `👤 Nama Pengirim: ${parsedData.namaPengirim}\n` +
                    `🚛 No Kendaraan: ${parsedData.noKendaraan}\n` +
                    `📝 Alasan Transfer: ${parsedData.alasanTransfer}\n\n` +
                    `📦 Items (${parsedData.items.length} barang):\n${itemsList}\n` +
                    `✅ Form sudah diisi dengan delay yang cukup untuk akurasi\n` +
                    `💾 Data sudah otomatis disimpan ke sistem\n` +
                    `� Otomatis klik "Kirim" dan "Sukses" di popup\n` +
                    `🎉 Proses transfer stock selesai total!`
                );
            } else {
                await ctx.telegram.editMessageText(
                    ctx.chat.id,
                    loadingMsg.message_id,
                    null,
                    `❌ Error filling transfer stock form. Please check the data format.`
                );
            }

        } catch (error) {
            console.error('Transfer stock data processing error:', error);
            await ctx.reply(
                `❌ *Error dalam format data*\n\n${error.message}\n\n` +
                `📝 *Format yang benar:*\n` +
                `PlantPenerima|NamaPengirim|NoKendaraan|AlasanTransfer|NamaBarang1|Qty1|NamaBarang2|Qty2|...\n\n` +
                `📋 *Contoh:*\n` +
                `• Satu barang: \`RAJAWALI 1|Eko|D 1234 a|Catatan|3/4|1\`\n` +
                `• Multiple barang: \`RAJAWALI 1|Eko|D 1234 a|Catatan|NamaBarang1|1|NamaBarang2|2|NamaBarang3|0.5\``,
                { parse_mode: 'Markdown' }
            );
        } finally {
            userStates.delete(userId);
            await ctx.reply('Select an option:', keyboards.postLoginMenu);
        }
    } else if (text.match(/^25\d{7}$/)) {
        // If no state is set but user sends ID, ask them to select menu first
        await ctx.reply('📋 Please select PPR List, PRD List, Cash PRD, PB PO/PL, RETUR BRG, or PYSN STOK from the menu first, then send the ID number.', keyboards.postLoginMenu);
    }
});

bot.action('portal_status', async (ctx) => {
    await ctx.answerCbQuery('Portal is active');
});

// Update PPR action handler
bot.action('check_ppr', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh PPR data...');
        
        // Create new PPRChecker instance only if not exists
        if (!pprChecker) {
            pprChecker = new PPRChecker(scraper.page);
        }
        
        // Force refresh data from web (always get latest data)
        const result = await pprChecker.fetchPPRData(1, true);

        if (result.success) {
            const message = pprChecker.formatPPRResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send PPR ID number to view details',
                { 
                    ...keyboards.getPPRKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await PPR ID
            userStates.set(ctx.from.id, 'awaiting_ppr_id');
        } else {
            await ctx.editMessageText('❌ No PPR data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('PPR check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching PPR data.', keyboards.postLoginMenu);
    }
});

// Update pagination handler (use cache for pagination)
bot.action(/ppr_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing pprChecker instance
        if (!pprChecker) {
            await ctx.editMessageText('❌ Please fetch PPR data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await pprChecker.fetchPPRData(page, false);

        if (result.success) {
            const message = pprChecker.formatPPRResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send PPR ID number to view details', {
                ...keyboards.getPPRKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for PPR ID input
            userStates.set(ctx.from.id, 'awaiting_ppr_id');
        }
    } catch (error) {
        console.error('Pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Production action handler
bot.action('check_production', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Production data...');
        
        // Create new ProductionChecker instance only if not exists
        if (!productionChecker) {
            productionChecker = new ProductionChecker(scraper.page);
        }
        
        // Force refresh data from web (always get latest data)
        const result = await productionChecker.fetchProductionData(1, true);

        if (result.success) {
            const message = productionChecker.formatProductionResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send Production ID number to view details',
                { 
                    ...keyboards.getProductionKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await Production ID
            userStates.set(ctx.from.id, 'awaiting_production_id');
        } else {
            await ctx.editMessageText('❌ No Production data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Production check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Production data.', keyboards.postLoginMenu);
    }
});

// Add Production pagination handler (use cache for pagination)
bot.action(/production_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing productionChecker instance
        if (!productionChecker) {
            await ctx.editMessageText('❌ Please fetch Production data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await productionChecker.fetchProductionData(page, false);

        if (result.success) {
            const message = productionChecker.formatProductionResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send Production ID number to view details', {
                ...keyboards.getProductionKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for Production ID input
            userStates.set(ctx.from.id, 'awaiting_production_id');
        }
    } catch (error) {
        console.error('Production pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Cash Production action handler
bot.action('check_cash_production', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Cash Production data...');
        
        // Ensure CashProductionChecker instance exists and is properly initialized
        if (!cashProductionChecker) {
            console.log('💰 Creating new CashProductionChecker instance');
            cashProductionChecker = new CashProductionChecker(scraper.page);
        } else {
            console.log('💰 Using existing CashProductionChecker instance');
        }
        
        console.log('💰 CashProductionChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await cashProductionChecker.fetchCashProductionData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} cash production items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = cashProductionChecker.formatCashProductionResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send Production ID number to view payment details',
                { 
                    ...keyboards.getCashProductionKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await Cash Production ID
            userStates.set(ctx.from.id, 'awaiting_cash_production_id');
        } else {
            console.log('❌ Failed to fetch cash production data:', result.error);
            await ctx.editMessageText('❌ No Cash Production data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Cash Production check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Cash Production data.', keyboards.postLoginMenu);
    }
});

// Simpler action name for Cash Production pagination (use cache for pagination)
bot.action(/cashprd_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        if (!cashProductionChecker) {
            await ctx.editMessageText('❌ Please fetch Cash Production data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await cashProductionChecker.fetchCashProductionData(page, false);

        if (result.success) {
            const message = cashProductionChecker.formatCashProductionResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send Production ID number to view payment details', {
                ...keyboards.getCashProductionKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            userStates.set(ctx.from.id, 'awaiting_cash_production_id');
        }
    } catch (error) {
        console.error('Cash Production pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Purchase action handler
bot.action('check_purchase', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Purchase data...');
        
        // Create new PurchaseChecker instance only if not exists
        if (!purchaseChecker) {
            console.log('🛒 Creating new PurchaseChecker instance');
            purchaseChecker = new PurchaseChecker(scraper.page);
        } else {
            console.log('🛒 Using existing PurchaseChecker instance');
        }
        
        console.log('🛒 PurchaseChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await purchaseChecker.fetchPurchaseData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} purchase items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = purchaseChecker.formatPurchaseResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send Purchase ID number to view details',
                { 
                    ...keyboards.getPurchaseKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await Purchase ID
            userStates.set(ctx.from.id, 'awaiting_purchase_id');
        } else {
            console.log('❌ Failed to fetch purchase data:', result.error);
            await ctx.editMessageText('❌ No Purchase data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Purchase check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Purchase data.', keyboards.postLoginMenu);
    }
});

// Add Purchase pagination handler (use cache for pagination)
bot.action(/purchase_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing purchaseChecker instance
        if (!purchaseChecker) {
            await ctx.editMessageText('❌ Please fetch Purchase data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await purchaseChecker.fetchPurchaseData(page, false);

        if (result.success) {
            const message = purchaseChecker.formatPurchaseResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send Purchase ID number to view details', {
                ...keyboards.getPurchaseKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for Purchase ID input
            userStates.set(ctx.from.id, 'awaiting_purchase_id');
        }
    } catch (error) {
        console.error('Purchase pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Sales action handler
bot.action('check_sales', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Sales data...');
        
        // Create new SalesChecker instance only if not exists
        if (!salesChecker) {
            console.log('💰 Creating new SalesChecker instance');
            salesChecker = new SalesChecker(scraper.page);
        } else {
            console.log('💰 Using existing SalesChecker instance');
        }
        
        console.log('💰 SalesChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await salesChecker.fetchSalesData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} sales items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = salesChecker.formatSalesResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message,
                { 
                    ...keyboards.getSalesKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
        } else {
            console.log('❌ Failed to fetch sales data:', result.error);
            await ctx.editMessageText('❌ No Sales data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Sales check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Sales data.', keyboards.postLoginMenu);
    }
});

// Add Sales pagination handler (use cache for pagination)
bot.action(/sales_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing salesChecker instance
        if (!salesChecker) {
            await ctx.editMessageText('❌ Please fetch Sales data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await salesChecker.fetchSalesData(page, false);

        if (result.success) {
            const message = salesChecker.formatSalesResult(result.data, result.pagination);
            await ctx.editMessageText(message, {
                ...keyboards.getSalesKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
        }
    } catch (error) {
        console.error('Sales pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Adjustment action handler
bot.action('check_adjustment', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Adjustment data...');
        
        // Create new AdjustmentChecker instance only if not exists
        if (!adjustmentChecker) {
            console.log('📦 Creating new AdjustmentChecker instance');
            adjustmentChecker = new AdjustmentChecker(scraper.page);
        } else {
            console.log('📦 Using existing AdjustmentChecker instance');
        }
        
        console.log('📦 AdjustmentChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await adjustmentChecker.fetchAdjustmentData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} adjustment items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = adjustmentChecker.formatAdjustmentResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send Adjustment ID to view details\n📝 Or send data to create: Stock Masuk,Note,Item Name,Qty',
                { 
                    ...keyboards.getAdjustmentKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await adjustment ID or data
            userStates.set(ctx.from.id, 'awaiting_adjustment_id');
        } else {
            console.log('❌ Failed to fetch adjustment data:', result.error);
            await ctx.editMessageText('❌ No Adjustment data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Adjustment check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Adjustment data.', keyboards.postLoginMenu);
    }
});

// Add Adjustment pagination handler (use cache for pagination)
bot.action(/adjustment_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing adjustmentChecker instance
        if (!adjustmentChecker) {
            await ctx.editMessageText('❌ Please fetch Adjustment data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await adjustmentChecker.fetchAdjustmentData(page, false);

        if (result.success) {
            const message = adjustmentChecker.formatAdjustmentResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send Adjustment ID to view details\n📝 Or send data to create: Stock Masuk,Note,Item Name,Qty', {
                ...keyboards.getAdjustmentKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for adjustment ID or data input
            userStates.set(ctx.from.id, 'awaiting_adjustment_id');
        }
    } catch (error) {
        console.error('Adjustment pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Back to Main Menu action handler
bot.action('back_to_main_menu', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ ᴘʟᴇᴀsᴇ ʟᴏɢɪɴ ғɪʀsᴛ!', keyboards.preLoginMenu);
            return;
        }

        // Clear any existing user state
        userStates.delete(ctx.from.id);
        
        // Show paginated main menu
        await ctx.editMessageText('🏠 ᴍᴀɪɴ ᴍᴇɴᴜ\n\nsᴇʟᴇᴄᴛ ᴀɴ ᴏᴘᴛɪᴏɴ:', keyboards.getPaginatedMainMenu(1));
        
    } catch (error) {
        console.error('Back to main menu error:', error);
        await ctx.editMessageText('⚠️ ᴇʀʀᴏʀ ᴏᴄᴄᴜʀʀᴇᴅ. ᴘʟᴇᴀsᴇ ᴛʀʏ ᴀɢᴀɪɴ.', keyboards.getPaginatedMainMenu(1));
    }
});

// Add Transfer Stock action handler
bot.action('check_transfer_stock', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching Transfer Stock data...');
        
        // Create new TransferStockChecker instance only if not exists
        if (!transferStockChecker) {
            console.log('📋 Creating new TransferStockChecker instance');
            transferStockChecker = new TransferStockChecker();
        } else {
            console.log('📋 Using existing TransferStockChecker instance');
        }
        
        console.log('📋 TransferStockChecker instance ready, navigating to page...');
        
        // Navigate to transfer stock page
        await transferStockChecker.navigateToTransferStock(scraper.page);
        
        // Get transfer stock table data
        const tableData = await transferStockChecker.getTransferStockTable(scraper.page);
        
        const message = transferStockChecker.formatTransferStockData(tableData);
        await ctx.telegram.editMessageText(
            ctx.chat.id,
            loadingMessage.message_id,
            null,
            message,
            { 
                ...keyboards.getTransferStockKeyboard(1, 1)
            }
        );
        
    } catch (error) {
        console.error('Transfer Stock check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Transfer Stock data.', keyboards.postLoginMenu);
    }
});

// Add Transfer Stock "Add Transfer" action handler
bot.action('add_transfer_stock', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        // Set state to await transfer stock data
        userStates.set(ctx.from.id, 'awaiting_transfer_stock_data');
        
        if (!transferStockChecker) {
            transferStockChecker = new TransferStockChecker();
        }
        
        const instructionMessage = transferStockChecker.getTransferStockInstructions();
        await ctx.editMessageText(instructionMessage, { parse_mode: 'Markdown' });
        
    } catch (error) {
        console.error('Add transfer stock action error:', error);
        await ctx.editMessageText('⚠️ Error occurred. Please try again.', keyboards.postLoginMenu);
    }
});

// Add Transfer Stock pagination handler
bot.action(/transfer_stock_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing transferStockChecker instance
        if (!transferStockChecker) {
            await ctx.editMessageText('❌ Please fetch Transfer Stock data first!', keyboards.postLoginMenu);
            return;
        }

        // Re-fetch table data for the requested page
        const tableData = await transferStockChecker.getTransferStockTable(scraper.page);
        
        const message = transferStockChecker.formatTransferStockData(tableData);
        await ctx.editMessageText(message, {
            ...keyboards.getTransferStockKeyboard(page, 1) // For now, assume 1 page
        });
        
    } catch (error) {
        console.error('Transfer Stock pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Error handling
bot.catch((err, ctx) => {
    console.error(`Error for ${ctx.updateType}`, err);
    ctx.reply('⚠️ An error occurred. Please try again later.');
});

// Start bot
bot.launch()
    .then(() => {
        console.log('🤖 Bot is running...');
    })
    .catch((err) => {
        console.error('Bot launch error:', err);
    });

// Enable graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

module.exports = bot;
// Add Confirm Stock action handler
bot.action('check_confirm_stock', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching Confirm Stock data...');
        
        // Create new ConfirmStockChecker instance only if not exists
        if (!confirmStockChecker) {
            console.log('✅ Creating new ConfirmStockChecker instance');
            confirmStockChecker = new ConfirmStockChecker(scraper.page);
        } else {
            console.log('✅ Using existing ConfirmStockChecker instance');
        }
        
        console.log('✅ ConfirmStockChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await confirmStockChecker.fetchConfirmStockData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} confirm stock items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = confirmStockChecker.formatConfirmStockResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send adjustment ID to approve (Example: 250800025)',
                { 
                    ...keyboards.getConfirmStockKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await confirm stock ID
            userStates.set(ctx.from.id, 'awaiting_confirm_stock_id');
        } else {
            console.log('❌ Failed to fetch confirm stock data:', result.error);
            await ctx.editMessageText('❌ No Confirm Stock data found or error occurred.', keyboards.getAdjustmentKeyboard(1, 1));
        }
    } catch (error) {
        console.error('Confirm Stock check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Confirm Stock data.', keyboards.getAdjustmentKeyboard(1, 1));
    }
});

// Add Confirm Stock pagination handler
bot.action(/confirm_stock_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing confirmStockChecker instance
        if (!confirmStockChecker) {
            await ctx.editMessageText('❌ Please fetch Confirm Stock data first!', keyboards.getAdjustmentKeyboard(1, 1));
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await confirmStockChecker.fetchConfirmStockData(page, false);

        if (result.success) {
            const message = confirmStockChecker.formatConfirmStockResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send adjustment ID to approve (Example: 250800025)', {
                ...keyboards.getConfirmStockKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for confirm stock ID input
            userStates.set(ctx.from.id, 'awaiting_confirm_stock_id');
        }
    } catch (error) {
        console.error('Confirm Stock pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Purchase Transaction action handler
bot.action('add_purchase_transaction', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        // Set state to await transaction data
        userStates.set(ctx.from.id, 'awaiting_purchase_transaction_data');
        
        const instructionMessage = `➕ Tambah Transaksi Pembelian\n\n` +
                                 `📝 Format data yang harus dikirim:\n` +
                                 `Type,Supplier,Payment,Termin,Invoice,Item1,Qty1,Disc1[,Item2,Qty2,Disc2,...]\n\n` +
                                 `📋 Type Pembelian:\n` +
                                 `• PL = Pembelian Langsung\n` +
                                 `• PO = Purchase Order\n\n` +
                                 `💰 Payment Type:\n` +
                                 `• Transfer, Cash, Debit, Hutang, Piutang\n\n` +
                                 `📄 Contoh Single Item:\n` +
                                 `PL,TOKO AP CIKADU,piutang,0,1234,Bj,1,0\n\n` +
                                 `📄 Contoh Multiple Items:\n` +
                                 `PL,TOKO AP CIKADU,piutang,0,1234,Bj,1,0,Karet,2,5000\n\n` +
                                 `⚠️ Pastikan setiap item memiliki 3 parameter: Nama,Qty,Discount`;
        
        await ctx.editMessageText(instructionMessage);
        
    } catch (error) {
        console.error('Add purchase transaction error:', error);
        await ctx.editMessageText('⚠️ Error occurred. Please try again.', keyboards.postLoginMenu);
    }
});

// Add Retur action handler
bot.action('check_retur', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Retur data...');
        
        // Create new ReturChecker instance only if not exists
        if (!returChecker) {
            returChecker = new ReturChecker(scraper.page);
        }
        
        // Force refresh data from web (always get latest data)
        const result = await returChecker.fetchReturData(1, true);

        if (result.success) {
            const message = returChecker.formatReturResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message + '\n\n💡 Send Retur ID number to view details',
                { 
                    ...keyboards.getReturKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
            
            // Set state to await Retur ID
            userStates.set(ctx.from.id, 'awaiting_retur_id');
        } else {
            await ctx.editMessageText('❌ No Retur data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Retur check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Retur data.', keyboards.postLoginMenu);
    }
});

// Add Retur pagination handler (use cache for pagination)
bot.action(/retur_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing returChecker instance
        if (!returChecker) {
            await ctx.editMessageText('❌ Please fetch Retur data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await returChecker.fetchReturData(page, false);

        if (result.success) {
            const message = returChecker.formatReturResult(result.data, result.pagination);
            await ctx.editMessageText(message + '\n\n💡 Send Retur ID number to view details', {
                ...keyboards.getReturKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
            
            // Maintain state for Retur ID input
            userStates.set(ctx.from.id, 'awaiting_retur_id');
        }
    } catch (error) {
        console.error('Retur pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Confirm Retur action handler
bot.action('confirm_retur', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        // Set state to await retur ID for confirmation
        userStates.set(ctx.from.id, 'awaiting_confirm_retur_id');
        
        const instructionMessage = `✅ Konfirmasi Retur Barang\n\n` +
                                 `📝 Kirim ID Retur yang ingin dikonfirmasi\n\n` +
                                 `📄 Contoh: 250800025\n\n` +
                                 `⚠️ Pastikan ID retur dalam status "Terkirim" untuk bisa dikonfirmasi`;
        
        await ctx.editMessageText(instructionMessage);
        
    } catch (error) {
        console.error('Confirm retur action error:', error);
        await ctx.editMessageText('⚠️ Error occurred. Please try again.', keyboards.postLoginMenu);
    }
});

// Add Piutang action handler
bot.action('check_piutang', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching piutang data...');
        
        // Create new PiutangChecker instance only if not exists
        if (!piutangChecker) {
            piutangChecker = new PiutangChecker(scraper.page);
        }
        
        // Fetch piutang summary data
        const result = await piutangChecker.fetchPiutangData();

        if (result.success) {
            const message = piutangChecker.formatPiutangSummary(result.data);
            
            // Set state to await customer name
            userStates.set(ctx.from.id, 'awaiting_customer_name');
            
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message
            );
        } else {
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                `❌ Error: ${result.error}`,
                keyboards.postLoginMenu
            );
        }
    } catch (error) {
        console.error('Piutang check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching piutang data.', keyboards.postLoginMenu);
    }
});

// Add Absensi action handler
bot.action('check_absensi', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching fresh Absensi data...');
        
        // Create new AbsensiChecker instance only if not exists
        if (!absensiChecker) {
            absensiChecker = new AbsensiChecker(scraper.page);
        }
        
        // Force refresh data from web (always get latest data)
        const result = await absensiChecker.fetchAbsensiData(1, true);

        if (result.success) {
            const message = absensiChecker.formatAbsensiResult(result.data, result.pagination);
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message,
                { 
                    ...keyboards.getAbsensiKeyboard(
                        result.pagination.currentPage,
                        result.pagination.totalPages
                    )
                }
            );
        } else {
            await ctx.editMessageText('❌ No Absensi data found or error occurred.', keyboards.postLoginMenu);
        }
    } catch (error) {
        console.error('Absensi check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching Absensi data.', keyboards.postLoginMenu);
    }
});

// Add Absensi pagination handler (use cache for pagination)
bot.action(/absensi_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing absensiChecker instance
        if (!absensiChecker) {
            await ctx.editMessageText('❌ Please fetch Absensi data first!', keyboards.postLoginMenu);
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await absensiChecker.fetchAbsensiData(page, false);

        if (result.success) {
            const message = absensiChecker.formatAbsensiResult(result.data, result.pagination);
            await ctx.editMessageText(message, {
                ...keyboards.getAbsensiKeyboard(
                    result.pagination.currentPage,
                    result.pagination.totalPages
                )
            });
        }
    } catch (error) {
        console.error('Absensi pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Add Absensi screenshot handler
bot.action('absensi_screenshot', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMsg = await ctx.reply('📸 Taking Absensi dashboard screenshot...');

        if (!absensiChecker) {
            absensiChecker = new AbsensiChecker(scraper.page);
        }

        const result = await absensiChecker.getAbsensiScreenshot();
        
        if (result && result.type === 'image') {
            await ctx.replyWithPhoto({ 
                source: result.data 
            }, { 
                caption: result.caption,
                parse_mode: 'HTML'
            });
        } else {
            await ctx.reply('❌ Could not take screenshot of Absensi dashboard');
        }

        await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
    } catch (error) {
        console.error('Absensi screenshot error:', error);
        await ctx.reply('⚠️ Error taking Absensi screenshot');
    }
});

// Add Confirm PPR action handler
bot.action('confirm_ppr', async (ctx) => {
    try {
        await ctx.answerCbQuery();
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ Please login first!', keyboards.preLoginMenu);
            return;
        }

        const loadingMessage = await ctx.editMessageText('🔄 Fetching pending PPR confirmations...');
        
        // Create new ConfirmPPRChecker instance only if not exists
        if (!confirmPPRChecker) {
            console.log('✅ Creating new ConfirmPPRChecker instance');
            confirmPPRChecker = new ConfirmPPRChecker(scraper.page);
        } else {
            console.log('✅ Using existing ConfirmPPRChecker instance');
        }
        
        console.log('✅ ConfirmPPRChecker instance ready, fetching data...');
        // Force refresh data from web (always get latest data)
        const result = await confirmPPRChecker.fetchPendingPPRData(1, true);

        if (result.success) {
            console.log(`✅ Successfully fetched ${result.data.length} pending PPR items`);
            console.log(`✅ Total cached items: ${result.pagination.totalItems}`);
            console.log(`✅ Total pages: ${result.pagination.totalPages}`);
            
            const message = confirmPPRChecker.formatPendingPPRResult(result.data, result.pagination);
            
            // CREATE KEYBOARD MANUALLY INSTEAD OF USING THE FUNCTION
            const keyboard = Markup.inlineKeyboard([
                // Navigation buttons
                ...(result.pagination.totalPages > 1 ? [[
                    ...(result.pagination.currentPage > 1 ? [Markup.button.callback('⬅️ Prev', `confirm_ppr_page_${result.pagination.currentPage - 1}`)] : []),
                    ...(result.pagination.currentPage < result.pagination.totalPages ? [Markup.button.callback('Next ➡️', `confirm_ppr_page_${result.pagination.currentPage + 1}`)] : [])
                ]] : []),
                // Back to PPR menu button
                [Markup.button.callback('🔙 Back to PPR List', 'check_ppr')]
            ]);
            
            await ctx.telegram.editMessageText(
                ctx.chat.id,
                loadingMessage.message_id,
                null,
                message,
                keyboard
            );
            
            // Set state to await PPR ID for confirmation
            userStates.set(ctx.from.id, 'awaiting_confirm_ppr_id');
        } else {
            console.log('❌ Failed to fetch pending PPR data:', result.error);
            await ctx.editMessageText('❌ No pending PPR confirmations found.', keyboards.getPPRKeyboard(1, 1));
        }
    } catch (error) {
        console.error('Confirm PPR check error:', error);
        await ctx.editMessageText('⚠️ Error occurred while fetching pending PPR data.', keyboards.getPPRKeyboard(1, 1));
    }
});

// Fix the confirm_ppr_page handler too
bot.action(/confirm_ppr_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        // Use existing confirmPPRChecker instance
        if (!confirmPPRChecker) {
            await ctx.editMessageText('❌ Please fetch pending PPR data first!', keyboards.getPPRKeyboard(1, 1));
            return;
        }

        // Use cached data for pagination (don't refresh on page navigation)
        const result = await confirmPPRChecker.fetchPendingPPRData(page, false);

        if (result.success) {
            const message = confirmPPRChecker.formatPendingPPRResult(result.data, result.pagination);
            
            // CREATE KEYBOARD MANUALLY INSTEAD OF USING THE FUNCTION
            const keyboard = Markup.inlineKeyboard([
                // Navigation buttons
                ...(result.pagination.totalPages > 1 ? [[
                    ...(result.pagination.currentPage > 1 ? [Markup.button.callback('⬅️ Prev', `confirm_ppr_page_${result.pagination.currentPage - 1}`)] : []),
                                       ...(result.pagination.currentPage < result.pagination.totalPages ? [Markup.button.callback('Next ➡️', `confirm_ppr_page_${result.pagination.currentPage + 1}`)] : [])
                ]] : []),
                // Back to PPR menu button
                [Markup.button.callback('🔙 Back to PPR List', 'check_ppr')]
            ]);
            
            await ctx.editMessageText(message, keyboard);
            
            // Maintain state for PPR ID input
            userStates.set(ctx.from.id, 'awaiting_confirm_ppr_id');
        }
    } catch (error) {
        console.error('Confirm PPR pagination error:', error);
        await ctx.answerCbQuery('Error changing page');
    }
});

// Handler untuk navigasi halaman menu utama
bot.action(/mainmenu_page_(\d+)/, async (ctx) => {
    try {
        await ctx.answerCbQuery();
        const page = parseInt(ctx.match[1]);
        
        if (!scraper || !scraper.page) {
            await ctx.editMessageText('❌ ᴘʟᴇᴀsᴇ ʟᴏɢɪɴ ғɪʀsᴛ!', keyboards.preLoginMenu);
            return;
        }
        
        console.log(`🔄 ɴᴀᴠɪɢᴀᴛɪɴɢ ᴛᴏ ᴍᴀɪɴ ᴍᴇɴᴜ ᴘᴀɢᴇ ${page}`);
        await ctx.editMessageText(`🏠 ᴍᴀɪɴ ᴍᴇɴᴜ - ᴘᴀɢᴇ ${page}\n\nsᴇʟᴇᴄᴛ ᴀɴ ᴏᴘᴛɪᴏɴ:`, keyboards.getPaginatedMainMenu(page));
    } catch (error) {
        console.error('ᴍᴀɪɴ ᴍᴇɴᴜ ᴘᴀɢɪɴᴀᴛɪᴏɴ ᴇʀʀᴏʀ:', error);
        await ctx.answerCbQuery('ᴇʀʀᴏʀ ᴄʜᴀɴɢɪɴɢ ᴘᴀɢᴇ');
    }
});
